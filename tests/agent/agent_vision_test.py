"""Independent geometric fixtures for offline CV; no user photos."""
import unittest

import cv2
import numpy as np

from agent import agent_vision as vision


def fixture(notch=True, seed=70):
    w,h=570,420
    x=np.arange(w,dtype=float)/w
    shade=np.rint(206+8*x).astype(np.uint8)
    im=np.repeat(np.tile(shade,(h,1))[:,:,None],3,axis=2)
    mask=np.zeros((h,w),np.uint8)
    pts=np.array([(69,65),(486,65),(486,335),(338,335),(338,271),(225,271),(225,335),(69,335)] if notch else
                 [(70,85),(455,55),(498,145),(441,337),(72,334),(48,210)],dtype=np.int32)
    cv2.fillPoly(mask,[pts],255)
    im[mask>0]=[54,91,43]
    rng=np.random.default_rng(seed)
    for i in range(110):
        xx,yy=rng.integers([96,86],[462,323])
        if mask[yy,xx]==0 or int(cv2.countNonZero(mask[yy-13:yy+14,xx-13:xx+14]))<729:
            continue
        color=tuple(map(int,rng.integers(32,194,3)))
        r=int(rng.integers(2,11))
        cv2.circle(im,(int(xx),int(yy)),r,color,-1)
        cv2.line(im,(int(xx),int(yy)),(int(xx)+int(rng.integers(4,13)),int(yy)-int(rng.integers(1,13))),[105,160,190],1)
    cv2.putText(im,"RT PCB",(118,225),cv2.FONT_HERSHEY_SIMPLEX,1.1,[145,188,182],2,cv2.LINE_AA)
    return im,mask


def iou(a,b):
    return float(np.count_nonzero((a>0)&(b>0)) / np.count_nonzero((a>0)|(b>0)))


class VisionTests(unittest.TestCase):
    def test_concave_and_polygon_on_mild_gradient(self):
        for notch in (True,False):
            with self.subTest(notch=notch):
                im,mask=fixture(notch)
                plan=vision.crop(im)
                self.assertEqual(plan["status"],"ok",plan)
                self.assertGreater(iou(plan["mask"],mask),.965)
                self.assertGreaterEqual(len(plan["nodes"]),5)

    def test_transparent_photo_and_blank_rejection(self):
        im,mask=fixture()
        self.assertEqual(vision.crop(im,mask)["method"],"alpha-outer")
        self.assertEqual(vision.crop(np.full_like(im,150))["status"],"review")

    def test_two_objects_and_clipped_rejection(self):
        img=np.full((220,300,3),190,dtype=np.uint8)
        img[35:175,35:115]=[39,92,56]
        img[35:175,167:247]=[44,94,56]
        self.assertEqual(vision.crop(img)["reason"],"competing_subjects")
        img[35:175,167:247]=190
        img[35:175,:115]=[39,92,56]
        self.assertEqual(vision.crop(img)["reason"],"subject_touches_image_edge")

    def test_affine_and_mirrored_alignment_with_heldout_matches(self):
        img,mask=fixture()
        expected=np.array([[.91,.12,18],[-.08,.95,23]])
        target=cv2.warpAffine(img,expected,(580,440),borderValue=(208,208,208))
        target_mask=cv2.warpAffine(mask,expected,(580,440),flags=cv2.INTER_NEAREST)
        for reflected in (False,True):
            with self.subTest(reflected=reflected):
                source=cv2.flip(img,1) if reflected else img
                source_mask=cv2.flip(mask,1) if reflected else mask
                mat=expected @ np.array([[-1,0,569],[0,1,0],[0,0,1]]) if reflected else expected
                plan=vision.align(source,target,source_mask,target_mask)
                self.assertEqual(plan["status"],"ok",plan)
                self.assertEqual(plan["mirrored"],reflected)
                a,b,c,d,e,f=plan["matrix"]
                found=np.array([[a,c,e],[b,d,f]])
                points=np.array([[130,120,1],[450,135,1],[420,290,1],[111,298,1]])
                self.assertLess(np.max(np.linalg.norm(points@found.T-points@mat.T,axis=1)),2.)
                self.assertGreaterEqual(plan["heldout_inliers"],4)

    def test_blank_or_unrelated_registration_is_review(self):
        im,mask=fixture()
        blank=np.full_like(im,100)
        self.assertIsNone(vision.align(blank,im)["matrix"])
        noise=np.random.default_rng(160).integers(0,256,im.shape,dtype=np.uint8)
        self.assertEqual(vision.align(noise,im,mask,mask)["status"],"review")


if __name__ == "__main__":
    unittest.main()
