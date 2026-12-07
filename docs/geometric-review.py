#!/usr/bin/env python3
"""Find geometrically consistent street-view matches for survey frames.

Outputs candidates for visual review. Reference node IDs identify source rows,
which can be shared by nearby nodes; they do not specify a video GPS fix.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path

import cv2
import numpy as np


def features(detector, path, reference=False):
    image = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    if image is None:
        return None, None
    scale = min(1, 720 / max(image.shape))
    image = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale < 1 else image
    mask = np.full(image.shape, 255, np.uint8)
    if reference:
        h, w = mask.shape
        # Exclude street-view UI in the corners and image attribution.
        mask[:int(h * .18), :int(w * .27)] = 0
        mask[int(h * .80):, :int(w * .23)] = 0
        mask[int(h * .82):, int(w * .85):] = 0
        mask[-max(2, int(h * .02)):,:] = 0
    keys, desc = detector.detectAndCompute(image, mask)
    if desc is None:
        return None, None
    # RootSIFT uses Hellinger distance for comparing gradient histograms.
    desc = np.sqrt(desc / (desc.sum(axis=1, keepdims=True) + 1e-7))
    return np.array([key.pt for key in keys], dtype=np.float32), desc


def geometry(matcher, query, reference):
    qxy, q = query
    rxy, r = reference
    if len(r) < 2:
        return None
    pairs = matcher.knnMatch(q, r, k=2)
    good = [pair[0] for pair in pairs if len(pair) == 2 and pair[0].distance < pair[1].distance * .76]
    unique = {}
    for match in sorted(good, key=lambda match: match.distance):
        unique.setdefault(match.trainIdx, match)
    good = list(unique.values())
    if len(good) < 9:
        return None
    a = np.array([qxy[m.queryIdx] for m in good])
    b = np.array([rxy[m.trainIdx] for m in good])
    _, mask = cv2.findFundamentalMat(a, b, cv2.USAC_MAGSAC, 2.0, .995, 2500)
    if mask is None:
        return None
    inliers = mask.ravel().astype(bool)
    n = int(inliers.sum())
    if n < 9:
        return None
    extent = np.minimum(np.ptp(a[inliers], axis=0), np.ptp(b[inliers], axis=0))
    if np.min(extent) < 38 or cv2.contourArea(cv2.convexHull(a[inliers])) < 1400:
        return None
    return {"inliers": n, "matches": len(good), "span": np.round(extent, 1).tolist()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    cv2.setNumThreads(2)
    cv2.setRNGSeed(453)
    frames = json.loads((args.run / "frame-locations.json").read_text())
    raw_refs = json.loads((args.run / "references.json").read_text())
    by_path = defaultdict(list)
    for ref in raw_refs:
        by_path[ref["path"]].append(ref["id"])
    for frame in frames:
        if frame.get("lat") is not None and frame.get("lon") is not None:
            by_path[str(args.run / "frames" / (frame["key"] + ".jpg"))].append("field:" + frame["key"])
    finder = cv2.SIFT_create(nfeatures=520, contrastThreshold=.025)
    refs, blocks = [], []
    for path, ids in by_path.items():
        record = features(finder, path, reference=not ids[0].startswith("field:"))
        if record[1] is not None:
            refs.append((ids, record))
            blocks.append(record[1])
    matrix = np.concatenate(blocks)
    owners = np.repeat(np.arange(len(refs)), [len(block) for block in blocks])
    index = cv2.flann_Index(matrix, {"algorithm": 1, "trees": 4})
    matcher = cv2.BFMatcher(cv2.NORM_L2)
    print(f"{len(refs)} visual references and {len(frames)} input images", flush=True)
    with args.output.open("w") as stream:
        for frame in frames:
            query = features(finder, args.run / "frames" / (frame["key"] + ".jpg"))
            result = []
            if query[1] is not None and len(query[1]) >= 9:
                near, distances = index.knnSearch(query[1], 7, params={"checks": 55})
                votes = np.bincount(owners[near].ravel(), (1 - np.minimum(distances, 1)).ravel(), minlength=len(refs))
                for id_ in np.argsort(votes)[-18:][::-1]:
                    ids, reference = refs[id_]
                    if "field:" + frame["key"] in ids:
                        continue
                    metrics = geometry(matcher, query, reference)
                    if metrics:
                        result.append({"references": ids, **metrics})
            result.sort(key=lambda row: (row["inliers"], -row["matches"]), reverse=True)
            stream.write(json.dumps({"frame": frame["key"], "source": frame["source"],
                                     "seconds": frame.get("seconds"), "matches": result[:6]}) + "\n")
            stream.flush()


if __name__ == "__main__":
    main()
