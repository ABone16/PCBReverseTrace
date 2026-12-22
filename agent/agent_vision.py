"""Local PCB image proposals. All output coordinates refer to original decoded pixels."""
import math

import cv2
import numpy as np


def _image(img):
    if not isinstance(img, np.ndarray) or img.ndim != 3 or img.shape[2] != 3 or img.dtype != np.uint8:
        raise ValueError("Expected uint8 BGR image")
    if min(img.shape[:2]) < 24:
        raise ValueError("Image must be at least 24 × 24")
    return img


def _small(img, max_edge, interpolation=cv2.INTER_AREA):
    h, w = img.shape[:2]
    ratio = min(1, max_edge / max(h, w))
    ww, hh = max(1, round(w * ratio)), max(1, round(h * ratio))
    return (img if (ww, hh) == (w, h) else cv2.resize(img, (ww, hh), interpolation=interpolation)), np.array([w/ww, h/h])


def _mask(mask, shape):
    if mask is None:
        return None
    if mask.shape != shape:
        raise ValueError("Mask size differs from image")
    return np.where(mask > 0, 255, 0).astype(np.uint8)


def crop(bgr, alpha=None):
    """Suggest an outer PCB path; refuse ambiguous backgrounds or clipped/competing objects."""
    raw = _image(bgr)
    h, w = raw.shape[:2]
    img, restore = _small(raw, 1000)
    hh, ww = img.shape[:2]
    method = "lab-background"
    alpha = _mask(alpha, (h,w))
    if alpha is not None and np.count_nonzero(alpha == 0) >= h*w*.015:
        fg = cv2.resize(alpha, (ww,hh), interpolation=cv2.INTER_NEAREST)
        method = "alpha-outer"
    else:
        lab = cv2.cvtColor(cv2.GaussianBlur(img,(5,5),0),cv2.COLOR_BGR2LAB).astype(np.float32)
        edge = np.concatenate([lab[0], lab[-1], lab[:,0], lab[:,-1]])
        center = np.median(edge, axis=0)
        weights = np.array([.62,1,1],dtype=np.float32)
        distances = np.linalg.norm((edge-center)*weights,axis=1)
        p85 = float(np.percentile(distances,85))
        if p85 > 26:
            return _crop_review(method, "varied_background", border_color_p85=round(p85,2))
        threshold = min(42,max(13,p85*1.8+7))
        dist = np.linalg.norm((lab-center)*weights,axis=2)
        possible = (dist <= threshold).astype(np.uint8)
        _, regions = cv2.connectedComponents(possible,connectivity=4)
        edge_labels = np.unique(np.concatenate([regions[0],regions[-1],regions[:,0],regions[:,-1]]))
        bg = np.isin(regions, edge_labels[edge_labels > 0])
        fg = ((~bg)*255).astype(np.uint8)
        fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((3,3),np.uint8))
    contours, _ = cv2.findContours(fg,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    contours = sorted(contours,key=cv2.contourArea,reverse=True)
    if not contours:
        return _crop_review(method, "no_subject")
    top = contours[0]
    area = float(cv2.contourArea(top))
    fraction = area / (hh*ww)
    metrics = {"area_fraction":round(fraction,5)}
    if not .022 <= fraction <= .84:
        return _crop_review(method, "implausible_subject_area", **metrics)
    if len(contours)>1 and cv2.contourArea(contours[1]) > area*.27:
        return _crop_review(method, "competing_subjects", **metrics)
    x,y,bw,bh = cv2.boundingRect(top)
    if min(x,y,ww-x-bw,hh-y-bh) < 1:
        return _crop_review(method, "subject_touches_image_edge", **metrics)
    if min(bw,bh) < 10 or area < .30*bw*bh:
        return _crop_review(method, "weak_subject_shape", **metrics)
    epsilon = max(.65, max(hh,ww)*.0009)
    while True:
        pts = cv2.approxPolyDP(top,epsilon,True).reshape(-1,2)
        if len(pts) <= 256:
            break
        epsilon *= 1.35
    if len(pts) < 3:
        return _crop_review(method, "no_valid_outline", **metrics)
    pts = np.clip(pts * restore, [0,0], [w-1,h-1])
    # Render the exact same outer polygon that the editor will reopen.
    mask = np.zeros((h,w),np.uint8)
    cv2.fillPoly(mask,[np.rint(pts).astype(np.int32)],255)
    nodes = [{"x":round(float(px),3),"y":round(float(py),3),"dx":0,"dy":0} for px,py in pts]
    return {"status":"ok","method":method,"nodes":nodes,"mask":mask,**metrics}


def _crop_review(method, reason, **metrics):
    return {"status":"review","method":method,"reason":reason,"nodes":[],"mask":None,**metrics}


def _features(img, mask, extractor):
    scaled, factor = _small(img, 1600)
    gray = cv2.cvtColor(scaled,cv2.COLOR_BGR2GRAY)
    if mask is not None:
        mask = cv2.resize(mask,(gray.shape[1],gray.shape[0]),interpolation=cv2.INTER_NEAREST)
        eroded = cv2.erode(mask,np.ones((5,5),np.uint8))
        if cv2.countNonZero(eroded) > 100:
            mask = eroded
    points, desc = extractor.detectAndCompute(gray,mask)
    coords = np.array([p.pt for p in points],dtype=np.float64).reshape(-1,2) * factor
    return coords, desc


def _reciprocal(a,b):
    if a is None or b is None or len(a)<2 or len(b)<2:
        return []
    bf = cv2.BFMatcher(cv2.NORM_L2)
    forward = {m.queryIdx:(m.trainIdx,m.distance) for m,n in
               (pair for pair in bf.knnMatch(a,b,k=2) if len(pair)==2) if m.distance < .76*n.distance}
    reverse = {m.queryIdx:m.trainIdx for m,n in
               (pair for pair in bf.knnMatch(b,a,k=2) if len(pair)==2) if m.distance < .76*n.distance}
    return sorted([(i,j,d) for i,(j,d) in forward.items() if reverse.get(j)==i],key=lambda a:(a[2],a[0]))


def _support_shape(img,mask):
    if mask is None or not cv2.countNonZero(mask):
        h,w = img.shape[:2]
        return float(w*h), np.array([w,h],dtype=np.float64)
    _,_,w,h = cv2.boundingRect(mask)
    return float(w*h), np.array([w,h],dtype=np.float64)


def _spread(pts, area, extent):
    if len(pts) < 3:
        return 0.
    dx,dy = np.ptp(pts,axis=0) / extent
    if min(dx,dy) < .20:
        return 0.
    return float(cv2.contourArea(cv2.convexHull(pts.astype(np.float32))))/area


def _errors(m, src, dst):
    return np.linalg.norm(src @ m[:,:2].T + m[:,2] - dst,axis=1)


def _sift_candidate(src_points, dst_points, matches, src_info, dst_info, threshold):
    if len(matches)<18:
        return {"reason":"insufficient_matches","matches":len(matches)}
    ii,jj,_ = np.array(matches).T
    a,b=src_points[ii.astype(int)],dst_points[jj.astype(int)]
    # Partition by distance rank to include diverse match quality in both sets.
    test=np.arange(len(a))%4==3
    train=~test
    fit, keep = cv2.estimateAffine2D(a[train],b[train],method=cv2.RANSAC,
        ransacReprojThreshold=threshold,maxIters=4500,confidence=.998,refineIters=12)
    if fit is None or keep is None:
        return {"reason":"no_stable_transform","matches":len(matches)}
    inliers = int(keep.sum())
    errors = _errors(fit,a[test],b[test])
    good = errors <= threshold
    verified = int(np.count_nonzero(good))
    validation_ratio = verified / len(errors)
    plausible = np.linalg.svd(fit[:,:2],compute_uv=False)
    all_consistent = _errors(fit,a,b) <= threshold
    src_area,src_extent=src_info
    dst_area,dst_extent=dst_info
    coverage = min(_spread(a[all_consistent],src_area,src_extent),
                   _spread(b[all_consistent],dst_area,dst_extent))
    n_src, n_dst = len(np.unique(np.floor(a[all_consistent]/max(threshold*2,1)),axis=0)),len(np.unique(np.floor(b[all_consistent]/max(threshold*2,1)),axis=0))
    info={"matches":len(matches),"train_inliers":inliers,
          "heldout_matches":int(len(errors)),"heldout_inliers":verified,
          "heldout_median_px":round(float(np.median(errors)),3),"heldout_p90_px":round(float(np.percentile(errors,90)),3),
          "heldout_inlier_fraction":round(validation_ratio,5),"coverage_bbox_fraction":round(coverage,5),
          "inlier_threshold_px":round(threshold,3)}
    if (inliers < 10 or verified < 4 or validation_ratio < .70 or coverage < .045
            or min(n_src,n_dst)<10 or plausible[1] < .08 or plausible[0] > 12
            or plausible[0]/plausible[1] > 2.5 or np.linalg.det(fit[:,:2]) <= 0):
        return {"reason":"low_heldout_support","score":0,**info}
    # Retain fitted matrix: held-out errors describe precisely the saved transform.
    return {"fit":fit,"score":float((inliers+verified)*min(1.,coverage/.15)*validation_ratio),**info}


def align(src_bgr,dst_bgr,src_mask=None,dst_mask=None):
    """Affine registration to reference, backed by withheld automatic feature matches."""
    src,dst = _image(src_bgr), _image(dst_bgr)
    src_mask,dst_mask=_mask(src_mask,src.shape[:2]),_mask(dst_mask,dst.shape[:2])
    threshold = max(2.5, min(12.,math.hypot(*dst.shape[:2])*.003))
    extractor=cv2.SIFT_create(nfeatures=3000,contrastThreshold=.018)
    d, dd=_features(dst,dst_mask,extractor)
    info_src,info_dst=_support_shape(src,src_mask),_support_shape(dst,dst_mask)
    candidates=[]
    for reflected in (False,True):
        img = cv2.flip(src,1) if reflected else src
        mask = cv2.flip(src_mask,1) if reflected and src_mask is not None else src_mask
        a,ad=_features(img,mask,extractor)
        candidate=_sift_candidate(a,d,_reciprocal(ad,dd),info_src,info_dst,threshold)
        candidate["mirrored"]=reflected
        if "fit" in candidate and reflected:
            mirror=np.array([[-1,0,src.shape[1]-1],[0,1,0],[0,0,1]])
            candidate["fit"]=candidate["fit"] @ mirror
        candidates.append(candidate)
    candidates.sort(key=lambda c:(c.get("score",0),c.get("matches",0)),reverse=True)
    best, runner=candidates
    fit=best.pop("fit",None)
    top_score=best.pop("score",0)
    method="sift-affine-heldout"
    if fit is None:
        return {"status":"review","method":method,"matrix":None,**best}
    if runner.get("score",0) >= .78*top_score:
        pts=np.array([[0,0],[src.shape[1]-1,0],[0,src.shape[0]-1]],dtype=float)
        difference=float(np.max(_errors(fit,pts,pts@runner["fit"][:,:2].T+runner["fit"][:,2])))
        if difference > threshold*4:
            return {"status":"review","method":method,"matrix":None,"reason":"ambiguous_orientation",**best}
    if src_mask is not None and dst_mask is not None:
        mini,scale=_small(dst_mask,720,cv2.INTER_NEAREST)
        normalized=fit / scale[:,None]
        warped=cv2.warpAffine(src_mask,normalized,(mini.shape[1],mini.shape[0]),flags=cv2.INTER_NEAREST)
        overlap=cv2.countNonZero(cv2.bitwise_and(warped,mini)) / max(1,cv2.countNonZero(cv2.bitwise_or(warped,mini)))
        best["outline_iou"]=round(overlap,5)
        if overlap < .50:
            return {"status":"review","method":method,"matrix":None,"reason":"outline_disagrees",**best}
    (a,c,e),(b,d,f)=fit.tolist()
    return {"status":"ok","method":method,"matrix":[a,b,c,d,e,f],**best}
