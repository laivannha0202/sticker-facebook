"""Local U2NETP inference. JSON lines on stdin/stdout; images never leave this process.
Preprocessing follows rembg's U2netpSession/BaseSession; model from its release.
"""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import time

import numpy as np
from PIL import Image, ImageOps

MODEL = Path(os.environ.get('STICKER_MODEL', Path(__file__).parent / 'models' / 'u2netp.onnx'))
MAX_STROKE_POINTS = 2500
DEFAULT_BRUSH_RADIUS = 4
MAX_BRUSH_RADIUS = 60
session = None

def remove_background(encoded):
    import onnxruntime as ort
    global session
    started = time.perf_counter()
    if session is None:
        if hashlib.md5(MODEL.read_bytes()).hexdigest() != '8e83ca70e441ab06c318d82300c84806':
            raise ValueError('Sai checksum của mô hình')
        options = ort.SessionOptions()
        options.intra_op_num_threads = min(4, os.cpu_count() or 1)
        options.inter_op_num_threads = 1
        session = ort.InferenceSession(str(MODEL), sess_options=options, providers=['CPUExecutionProvider'])
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(base64.b64decode(encoded, validate=True))))
    if image.width < 1 or image.height < 1 or max(image.size) > 512:
        raise ValueError('Ảnh phải có cạnh tối đa 512 px')
    rgba = image.convert('RGBA')
    rgb = np.asarray(rgba.convert('RGB').resize((320, 320), Image.Resampling.LANCZOS), dtype=np.float32)
    rgb /= max(float(rgb.max()), 1e-6)
    rgb = (rgb - np.array([.485, .456, .406], dtype=np.float32)) / np.array([.229, .224, .225], dtype=np.float32)
    tensor = np.expand_dims(rgb.transpose(2, 0, 1), 0).astype(np.float32)
    prediction = np.squeeze(session.run(None, {session.get_inputs()[0].name: tensor})[0][:, 0, :, :])
    low, high = float(prediction.min()), float(prediction.max())
    if not np.isfinite(prediction).all() or high - low < 1e-6:
        raise ValueError('Không phát hiện được chủ thể rõ ràng')
    mask = Image.fromarray(np.uint8(np.clip((prediction-low)/(high-low), 0, 1)*255))
    mask = mask.resize(rgba.size, Image.Resampling.LANCZOS)
    alpha = np.asarray(mask, dtype=np.uint16) * np.asarray(rgba.getchannel('A'), dtype=np.uint16) // 255
    rgba.putalpha(Image.fromarray(alpha.astype(np.uint8)))
    output = io.BytesIO()
    rgba.save(output, format='PNG')
    return {'png':base64.b64encode(output.getvalue()).decode('ascii'), 'elapsedMs':round((time.perf_counter()-started)*1000)}

def parse_strokes(strokes, width, height):
    """Validate correction strokes. Each point: x, y, keep (bool), r (1..60, default 4), new (bool, default False).
    `new` starts a separate stroke; otherwise a point joins the previous one with a thick line when keep matches."""
    if not isinstance(strokes, list) or len(strokes) > MAX_STROKE_POINTS:
        raise ValueError('Quá nhiều nét chỉnh sửa (tối đa 2500 điểm)')
    parsed = []
    for stroke in strokes:
        if not isinstance(stroke, dict):
            raise ValueError('Nét chỉnh sửa không hợp lệ')
        x, y, keep = stroke.get('x'), stroke.get('y'), stroke.get('keep')
        r, new = stroke.get('r', DEFAULT_BRUSH_RADIUS), stroke.get('new', False)
        if (type(x) is not int or type(y) is not int or type(keep) is not bool
                or type(r) is not int or not 1 <= r <= MAX_BRUSH_RADIUS or type(new) is not bool
                or not (0 <= x < width and 0 <= y < height)):
            raise ValueError('Nét chỉnh sửa không hợp lệ')
        parsed.append((x, y, keep, r, new))
    return parsed

def paint_strokes(mask, strokes):
    import cv2
    previous = None
    for x, y, keep, r, new in strokes:
        value = cv2.GC_FGD if keep else cv2.GC_BGD
        if previous is not None and not new and previous[2] == keep:
            cv2.line(mask, (previous[0], previous[1]), (x, y), value, 2*r+1)
        cv2.circle(mask, (x, y), r, value, -1)
        previous = (x, y, keep)

def grabcut_background(encoded, rect, strokes):
    import cv2
    cv2.setNumThreads(2)
    cv2.setRNGSeed(0)
    started = time.perf_counter()
    rgba = ImageOps.exif_transpose(Image.open(io.BytesIO(base64.b64decode(encoded, validate=True)))).convert('RGBA')
    width, height = rgba.size
    if max(width, height) > 512 or min(width, height) < 3:
        raise ValueError('GrabCut cần ảnh từ 3 đến 512 px mỗi cạnh')
    if not isinstance(rect, list) or len(rect) != 4 or any(type(v) is not int for v in rect):
        raise ValueError('Hãy vẽ khung chữ nhật quanh chủ thể trước')
    x, y, w, h = rect
    if x < 0 or y < 0 or w < 2 or h < 2 or x+w > width or y+h > height or w*h >= width*height:
        raise ValueError('Khung phải nằm trong ảnh và chừa nền bên ngoài')
    parsed = parse_strokes(strokes, width, height)
    rgb = np.asarray(rgba.convert('RGB'))
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    mask = np.zeros((height, width), np.uint8)
    background = np.zeros((1, 65), np.float64)
    foreground = np.zeros((1, 65), np.float64)
    cv2.grabCut(bgr, mask, (x, y, w, h), background, foreground, 5, cv2.GC_INIT_WITH_RECT)
    paint_strokes(mask, parsed)
    if parsed:
        cv2.grabCut(bgr, mask, None, background, foreground, 3, cv2.GC_INIT_WITH_MASK)
    alpha = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    if not np.any(alpha):
        raise ValueError('Không tìm thấy chủ thể. Hãy chỉnh khung hoặc tô cọ giữ.')
    alpha = cv2.GaussianBlur(alpha, (3, 3), .5)
    alpha[mask == cv2.GC_FGD] = 255
    alpha[mask == cv2.GC_BGD] = 0
    original_alpha = np.asarray(rgba.getchannel('A'), dtype=np.uint16)
    rgba.putalpha(Image.fromarray((alpha.astype(np.uint16)*original_alpha//255).astype(np.uint8)))
    output = io.BytesIO()
    rgba.save(output, format='PNG')
    return {'png':base64.b64encode(output.getvalue()).decode('ascii'), 'elapsedMs':round((time.perf_counter()-started)*1000)}

if __name__ == '__main__':
    for line in sys.stdin:
        request = {}
        try:
            request = json.loads(line)
            if request.get('method') == 'grabcut':
                result = grabcut_background(request['image'], request.get('rect'), request.get('strokes', []))
            else:
                result = remove_background(request['image'])
            response = {'id':request['id'], 'ok':True, **result}
        except Exception as error:
            response = {'id':request.get('id'), 'ok':False, 'error':str(error)[:180]}
        print(json.dumps(response), flush=True)
