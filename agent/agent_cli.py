"""ReverseTrace Next automation: explicit local inputs, separate review artifacts."""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
import os
import struct
import sys
import time
import uuid
import warnings
from pathlib import Path, PureWindowsPath

MAGIC = b"RTPROJ1\0"
MiB = 1024 * 1024
MAX_IMAGE, MAX_TOTAL, MAX_INDEX = 32 * MiB, 384 * MiB, 4 * MiB
MAX_LAYERS, MAX_DIM, MAX_PIXELS = 64, 16000, 64_000_000
IMAGE_TYPES = {"JPEG":"image/jpeg", "PNG":"image/png", "WEBP":"image/webp", "BMP":"image/bmp", "GIF":"image/gif", "AVIF":"image/avif"}
I = [1,0,0,1,0,0]

def scoped(workspace, value):
    root = Path(workspace).resolve(strict=True)
    if not root.is_dir():
        raise ValueError("workspace must be a directory")
    if not isinstance(value, str) or not value or len(value) > 500:
        raise ValueError("use a nonempty path relative to workspace")
    rel = PureWindowsPath(value)
    if rel.drive or rel.root or any(p.startswith(".") or ":" in p for p in rel.parts):
        raise ValueError("only ordinary relative paths inside workspace are allowed")
    p = root.joinpath(*rel.parts).resolve()
    if not p.is_relative_to(root) or p == root or any(part.startswith(".") for part in p.relative_to(root).parts):
        raise ValueError("path must stay inside workspace and outside hidden directories")
    return p

def relative(workspace, target):
    return target.relative_to(Path(workspace).resolve()).as_posix()

def load_bytes(p, limit):
    if not p.is_file() or not 0 < p.stat().st_size <= limit:
        raise ValueError(f"missing or oversized file: {p.name}")
    with p.open("rb") as f:
        raw = f.read(limit + 1)
    if not 0 < len(raw) <= limit:
        raise ValueError(f"oversized file: {p.name}")
    return raw

def dependencies():
    try:
        import cv2
        import numpy as np
        from PIL import Image, ImageOps
    except ImportError as e:
        raise RuntimeError("Run Setup_Agent.cmd to install local automation dependencies.") from e
    return cv2, np, Image, ImageOps

def decode(raw):
    cv, np, Image, ops = dependencies()
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(raw)) as img:
            mime = IMAGE_TYPES.get(img.format)
            w, h = img.size
            if not mime or max(w,h) > min(MAX_DIM,8192) or w*h > min(MAX_PIXELS,32_000_000) or w*h < 64:
                raise ValueError("unsupported raster image or image dimensions")
            if getattr(img,"is_animated",False):
                raise ValueError("animated images are not PCB layers")
            rgba = np.asarray(ops.exif_transpose(img).convert("RGBA"))
    return cv.cvtColor(rgba,cv.COLOR_RGBA2BGR), np.ascontiguousarray(rgba[:,:,3]), mime

def decode_json(raw):
    return json.loads(raw.decode("utf-8"), parse_constant=lambda x: (_ for _ in ()).throw(ValueError("non-finite JSON")))

def read_project(p):
    raw = load_bytes(p,12+MAX_INDEX+MAX_TOTAL)
    if raw[:8] != MAGIC or len(raw)<12:
        raise ValueError("not a ReverseTrace .rtproject")
    n = struct.unpack_from("<I",raw,8)[0]
    if not 0<n<=MAX_INDEX or 12+n>len(raw):
        raise ValueError("archive manifest is invalid")
    x = decode_json(raw[12:12+n])
    project, info = x["project"], x["images"]
    if x["version"]!=1 or not 1<=len(project["layers"])==len(info)<=MAX_LAYERS:
        raise ValueError("archive layer count or format is invalid")
    pos=12+n
    files=[]
    for l, desc in zip(project["layers"],info):
        length=desc["size"]
        if not isinstance(length,int) or not 0<length<=MAX_IMAGE or pos+length>len(raw):
            raise ValueError("invalid archive image extent")
        if desc["type"] not in IMAGE_TYPES.values() or not isinstance(l.get("name"),str):
            raise ValueError("invalid archive layer")
        files.append((l["name"],raw[pos:pos+length]))
        pos+=length
    if pos!=len(raw):
        raise ValueError("extra bytes in archive")
    return project, files

def encode_project(p,session,raws,mimes):
    meta = json.dumps({"version":1,"project":session,"images":[{"type":m,"size":len(r)} for r,m in zip(raws,mimes)]},
                      ensure_ascii=False,separators=(",",":"),allow_nan=False).encode("utf-8")
    if len(meta)>MAX_INDEX:
        raise ValueError("project metadata exceeds limit")
    with p.open("xb") as f:
        f.write(MAGIC+struct.pack("<I",len(meta))+meta)
        for b in raws:
            f.write(b)

def as_path(nodes, mask_shape):
    cv,np,_,_=dependencies()
    if not isinstance(nodes,list) or not 3<=len(nodes)<=4096:
        raise ValueError("invalid editable outline")
    pts=[]
    for k,a in enumerate(nodes):
        b=nodes[(k+1)%len(nodes)]
        p=np.array([a["x"],a["y"]],float)
        q=np.array([b["x"],b["y"]],float)
        u=p+np.array([a["dx"],a["dy"]],float)
        v=q-np.array([b["dx"],b["dy"]],float)
        if not np.isfinite([p,q,u,v]).all() or np.abs([p,q,u,v]).max()>1e6:
            raise ValueError("invalid editable outline position")
        span=np.linalg.norm(u-p)+np.linalg.norm(v-u)+np.linalg.norm(q-v)
        steps=min(48,max(1,math.ceil(span/3))) if np.any(p!=u) or np.any(v!=q) else 1
        for t in np.linspace(0,1,steps,endpoint=False):
            pts.append((1-t)**3*p+3*(1-t)**2*t*u+3*(1-t)*t*t*v+t**3*q)
    mask=np.zeros(mask_shape,np.uint8)
    cv.fillPoly(mask,[np.rint(pts).astype(np.int32)],255)
    return mask

def image_write(path,bgr,alpha):
    cv,np,_,_=dependencies()
    ok,out=cv.imencode(".png",np.dstack((bgr,alpha)),[cv.IMWRITE_PNG_COMPRESSION,3])
    if not ok:
        raise ValueError("could not encode PNG")
    with path.open("xb") as f:
        f.write(out.tobytes())

def controls_fit(spec, src_shape, dst_shape):
    cv,np,_,_=dependencies()
    def points(a,b, minimum, maximum):
        v=np.asarray(a,dtype=float); w=np.asarray(b,dtype=float)
        if v.ndim!=2 or v.shape[1]!=2 or v.shape!=w.shape or not minimum<=len(v)<=maximum or not np.isfinite(v).all() or not np.isfinite(w).all():
            raise ValueError("control points must be paired finite [x,y] sets")
        for pts,shape in [(v,src_shape),(w,dst_shape)]:
            if (pts<0).any() or (pts[:,0]>=shape[1]).any() or (pts[:,1]>=shape[0]).any():
                raise ValueError("control points outside their original image")
        return v,w
    src,dst=points(spec["source"],spec["reference"],3,64)
    def conditioned(p):
        v=np.linalg.svd(p-p.mean(axis=0),compute_uv=False)
        return v[0]>3 and v[1]/v[0]>.025
    if not conditioned(src) or not conditioned(dst):
        raise ValueError("use at least 3 well-spread, non-collinear landmark pairs")
    design=np.column_stack((src,np.ones(len(src))))
    m=np.linalg.lstsq(design,dst,rcond=None)[0].T
    singular=np.linalg.svd(m[:,:2],compute_uv=False)
    if singular[0]>100 or singular[1]<.001 or singular[0]/singular[1]>20:
        raise ValueError("landmark fit is degenerate")
    result={"matrix":[float(k) for k in m.T.reshape(-1)],"status":"review","method":"manual_landmarks",
            "fit_median_px":float(np.median(np.linalg.norm(design@m.T-dst,axis=1))),
            "reason":"manual fit needs independent checks"}
    if "check_source" in spec or "check_reference" in spec:
        a,b=points(spec.get("check_source"),spec.get("check_reference"),3,64)
        if any((np.linalg.norm(src-p,axis=1)<1).any() or (np.linalg.norm(dst-q,axis=1)<1).any() for p,q in zip(a,b)):
            raise ValueError("held-out check points overlap fit points")
        e=np.linalg.norm(np.column_stack((a,np.ones(len(a))))@m.T-b,axis=1)
        p90=float(np.percentile(e,90))
        gate=max(2.,math.hypot(*dst_shape[:2])*.004)
        result.update(check_p90_px=p90,check_count=len(e),check_gate_px=gate)
        if p90<=gate and conditioned(b):
            result.update(status="ok",reason="independent supplied checkpoints within gate")
        else:
            result["reason"]="independent checkpoints exceed gate or lack spread"
    return result

def public(data):
    return {k:v for k,v in data.items() if k not in {"mask","nodes"}}

def canvas_mat(m):
    _,np,_,_=dependencies()
    if not isinstance(m,list) or len(m)!=6 or any(not isinstance(x,(int,float)) or not math.isfinite(x) or abs(x)>1e8 for x in m):
        raise ValueError("invalid transform")
    return np.asarray(m,dtype=float).reshape(3,2).T

def process(workspace, images, output, reference=0, landmarks=None, base_project=None):
    # Inputs and outputs are caller-selected relative paths. No network access.
    cv,np,_,_=dependencies()
    from .agent_vision import crop, align
    target=scoped(workspace,output)
    if target.exists() or not target.parent.is_dir():
        raise ValueError("choose a new output folder with an existing parent")
    if isinstance(images,str):
        raise ValueError("images must be an array of relative paths")
    images=list(images or [])
    if bool(images)==bool(base_project):
        raise ValueError("provide images or base_project, not both")
    if len(images)>MAX_LAYERS:
        raise ValueError("too many images")
    if base_project:
        original, files=read_project(scoped(workspace,base_project))
        layers=original["layers"]
        # Keep the saved reference so existing transforms and via coordinates stay valid.
        ix=next((i for i,l in enumerate(layers) if l["id"]==original.get("reference")),0)
        if reference not in (None,0,ix):
            raise ValueError("changing the reference of a base project is not supported")
        reference=ix
    else:
        original={}
        files=[]
        total_bytes=0
        for p in images:
            src=scoped(workspace,p)
            raw=load_bytes(src,MAX_IMAGE)
            total_bytes+=len(raw)
            if total_bytes>MAX_TOTAL:
                raise ValueError("combined originals exceed project limit")
            files.append((src.name,raw))
        layers=[{"id":uuid.uuid4().hex,"name":name[:250],"nodes":[],"closed":False,"visible":True,
                 "opacity":1,"flip":False,"registered":False,"matrix":I.copy()} for name,_ in files]
    if not isinstance(reference,int) or isinstance(reference,bool) or not 0<=reference<len(files):
        raise ValueError("reference is a zero-based layer index")
    marks=landmarks or {}
    if not isinstance(marks,dict) or not set(marks)<=({str(i) for i in range(len(files))}-{str(reference)}):
        raise ValueError("landmarks keys must be non-reference zero-based layer indices")
    ref_bgr,ref_alpha,ref_mime=decode(files[reference][1])
    if ref_bgr.shape[0]*ref_bgr.shape[1]*len(files)>256_000_000:
        raise ValueError("output pixel budget exceeded; split the batch")
    def cut(l,bgr,alpha):
        if l["closed"]:
            return {"status":"ok","method":"preserved_outline","nodes":l["nodes"],"mask":as_path(l["nodes"],alpha.shape)}
        ans=crop(bgr,alpha)
        if ans["status"]=="ok" and ans.get("mask") is not None and 3<=len(ans.get("nodes",[]))<=4096:
            l.update(nodes=ans["nodes"],closed=True,previewMask=True)
            return ans
        return {**ans,"status":"review","mask":None}
    target.mkdir(exist_ok=False)
    ref_cut=cut(layers[reference], ref_bgr, ref_alpha)
    report={"version":1,"status":"ok","reference":reference,"output":relative(workspace,target),
            "project":relative(workspace,target/"review.rtproject"),"report":relative(workspace,target/"report.json"),
            "review_required":[],"layers":[],
            "notice":"Automatic geometry is a suggestion, not board identity or electrical connectivity. Review with wipe view."}
    mimes=[]
    for i,(l,(name,raw)) in enumerate(zip(layers,files)):
        bgr,alpha,mime=(ref_bgr,ref_alpha,ref_mime) if i==reference else decode(raw)
        h,w=alpha.shape
        if base_project and (l.get("width"),l.get("height"))!=(w,h):
            raise ValueError(f"archive size mismatch at layer {i}")
        l.update(width=w,height=h)
        mimes.append(mime)
        trim=ref_cut if i==reference else cut(l,bgr,alpha)
        mask=trim.get("mask")
        matte=np.minimum(alpha,mask) if mask is not None else None
        if i==reference:
            placement={"status":"ok","method":"reference","matrix":I.copy()}
        elif str(i) in marks:
            placement=controls_fit(marks[str(i)],bgr.shape,ref_bgr.shape)
        elif base_project and l.get("registered"):
            placement={"status":"ok","method":"preserved_registration","matrix":l["matrix"]}
        else:
            placement=align(bgr,ref_bgr,mask,ref_cut.get("mask"))
        matrix=placement.get("matrix")
        # A tentative manual fit is useful as an editing starting point; uncertain automatic fits are never applied.
        if matrix is not None and (placement["status"]=="ok" or placement["method"]=="manual_landmarks"):
            l["matrix"]=matrix
            l["registered"]=placement["status"]=="ok"
        else:
            k=min(ref_bgr.shape[1]/w,ref_bgr.shape[0]/h)
            l.update(matrix=[k,0,0,k,(ref_bgr.shape[1]-k*w)/2,(ref_bgr.shape[0]-k*h)/2],registered=False)
        needs=trim["status"]!="ok" or placement["status"]!="ok"
        l["agentReview"]={"crop":trim["status"],"alignment":placement["status"]} if needs else None
        if needs:
            report["status"]="review"
            report["review_required"].append(i)
        item={"index":i,"name":name,"sha256":hashlib.sha256(raw).hexdigest(),"width":w,"height":h,
              "crop":public(trim),"alignment":public(placement),"applied_matrix":l["matrix"]}
        if matte is not None:
            p=target/f"layer-{i+1:02d}-cut.png"; image_write(p,bgr,matte); item["cut_png"]=relative(workspace,p)
        if matte is not None and l["registered"]:
            p=target/f"layer-{i+1:02d}-aligned.png"; M=canvas_mat(l["matrix"])
            # Premultiply for interpolation, then unpremultiply to avoid coloured fringes.
            rgba=np.dstack((bgr.astype(np.float32)*(matte[:,:,None].astype(np.float32)/255),matte))
            warped=cv.warpAffine(rgba,M,(ref_bgr.shape[1],ref_bgr.shape[0]),flags=cv.INTER_LINEAR)
            new_alpha=np.clip(np.rint(warped[:,:,3]),0,255).astype(np.uint8)
            colour=np.divide(warped[:,:,:3]*255,warped[:,:,3:4],
                             out=np.zeros_like(warped[:,:,:3]),where=warped[:,:,3:4]>.1)
            image_write(p,np.clip(np.rint(colour),0,255).astype(np.uint8),new_alpha)
            item["aligned_png"]=relative(workspace,p)
        report["layers"].append(item)
    now=int(time.time()*1000)
    session={**original,"id":uuid.uuid4().hex,"name":("Agent 复核 · "+target.name)[:200],"updated":now,
             "layers":layers,"reference":layers[reference]["id"],"active":next((l["id"] for i,l in enumerate(layers) if i!=reference),layers[reference]["id"]),
             "mode":"wipe" if len(layers)>1 else "edit","zoom":1,"pan":[0,0],"wipe":.5,
             "events":list(original.get("events",[]))[-100:]+[{"at":now,"label":f"Agent 自动裁剪与配准 · {len(report['review_required'])} 层待复核"}]}
    encode_project(target/"review.rtproject",session,[r for _,r in files],mimes)
    with (target/"report.json").open("x",encoding="utf-8") as f:
        json.dump(report,f,ensure_ascii=False,indent=2,allow_nan=False)
    return report

def inspect_report(workspace,output):
    return decode_json(load_bytes(scoped(workspace,str(PureWindowsPath(output)/"report.json")),2*MiB))

def demo(workspace,output="demo-input"):
    cv,np,_,_=dependencies()
    d=scoped(workspace,output)
    d.mkdir(exist_ok=False)
    rng=np.random.default_rng(450)
    board=np.full((490,730,3),(220,213,206),np.uint8)
    hull=np.array([[143,106],[544,89],[604,140],[594,379],[506,401],[499,357],[387,361],[385,412],[146,404],[113,365],[118,143]])
    cv.fillPoly(board,[hull],(31,107,42))
    for j in range(130):
        x=int(rng.integers(152,566)); y=int(rng.integers(121,345)); r=int(rng.integers(2,10))
        cv.circle(board,(x,y),r,(12+int(rng.integers(160)),160+int(rng.integers(92)),180),int(rng.integers(1,3)))
        if j%7==0:
            cv.putText(board,f"R{j}",(x,y),cv.FONT_HERSHEY_SIMPLEX,.36,(215,245,209),1,cv.LINE_AA)
    for xy in [(146,143),(560,155),(550,353),(157,365)]:
        cv.circle(board,xy,13,(45,190,198),-1);cv.circle(board,xy,5,(43,40,36),-1)
    m=cv.getRotationMatrix2D((365,245),9,.94)
    m[:,2]+=[11,-15]
    moved=cv.warpAffine(board,m,(730,490),borderValue=(220,213,206))
    mirror=cv.flip(board,1)
    args=[("reference.png",board),("rotated.png",moved),("mirrored.png",mirror),("blank.png",np.full_like(board,210))]
    for filename,picture in args:
        p=d/filename
        ok,encoded=cv.imencode(".png",picture)
        if not ok:
            raise ValueError("cannot encode demo image")
        with p.open("xb") as f:
            f.write(encoded.tobytes())
    return {"images":[relative(workspace,d/name) for name,_ in args[:3]],
            "negative_image":relative(workspace,d/args[3][0]),"reference":0,
            "note":"Synthetic fixture. For an abstention demonstration, add negative_image to images."}

def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--workspace",required=True,type=Path,help="an existing folder; all other paths are relative to it")
    sub=p.add_subparsers(dest="action",required=True)
    d=sub.add_parser("demo",help="create synthetic inputs"); d.add_argument("--output",default="demo-input")
    i=sub.add_parser("inspect",help="read a completed report");i.add_argument("--output",required=True)
    a=sub.add_parser("process",help="crop and register a batch into a new project")
    a.add_argument("--output",required=True); a.add_argument("--images",nargs="+");a.add_argument("--reference",type=int,default=0)
    a.add_argument("--base-project");a.add_argument("--landmarks",help="workspace-relative JSON file")
    ns=p.parse_args(argv)
    try:
        if ns.action=="demo":
            result=demo(ns.workspace,ns.output)
        elif ns.action=="inspect":
            result=inspect_report(ns.workspace,ns.output)
        else:
            marks=decode_json(load_bytes(scoped(ns.workspace,ns.landmarks),256_000)) if ns.landmarks else None
            result=process(ns.workspace,ns.images,ns.output,ns.reference,marks,ns.base_project)
        print(json.dumps(result,ensure_ascii=True,allow_nan=False))
        return 2 if result.get("status")=="review" else 0
    except Exception as e:
        print(json.dumps({"status":"error","error":str(e)},ensure_ascii=True),file=sys.stderr)
        return 1

if __name__=="__main__":
    sys.exit(main())
