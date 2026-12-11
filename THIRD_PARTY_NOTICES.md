# Third-party components

Portable distributions additionally bundle Node.js (MIT and bundled third-party notices), CPython (PSF License), and a PyInstaller bootloader (GPL with bootloader exception). License texts and Python distribution metadata are included under runtime/. The bootloader exception permits distributing the packaged application under its own license. Complete application source is included under source/; native Messenger dependency source is linked below.

- **meta-messenger.js 1.1.3** — AGPL-3.0-or-later. Unofficial Messenger transport, including E2EE StickerMessage. Source: https://github.com/yumi-team/meta-messenger.js . Native binaries are obtained by the dependency installer and are not checked into this repository.
- **messagix.dll (dựng từ nguồn, bridge/native/)** — gồm **mautrix/meta** (AGPL-3.0) commit `98a15d2517e5f9248933e21771978eef0e5d0aa4` (https://github.com/mautrix/meta), **whatsmeow** (MPL-2.0) `2e604102efac` (https://github.com/tulir/whatsmeow), và wrapper Go của yumi-team/meta-messenger.js (AGPL-3.0) commit `df5ec17a7c0d68b73357b7cb1a71dfe16d8a42ad` kèm `scripts/native/wrapper-dgw.patch`. Dựng lại bằng `scripts/native/build-native.ps1`; binary không nằm trong git.
- **koffi 2.16.3** and **yumi-json-bigint 1.0.0** — MIT. Direct (previously transitive) dependencies of the bridge: off-main-thread native call for sticker sending. https://github.com/Koromix/koffi
- **U²-Net / u2netp** — original project: https://github.com/xuebinqin/U-2-Net (Apache-2.0). ONNX weights distributed by rembg: https://github.com/danielgatis/rembg/releases/tag/v0.0.0 . Model files are downloaded locally and not redistributed in this repository.
- **rembg** — MIT. U2netp preprocessing/postprocessing follows its BaseSession and U2netpSession implementation: https://github.com/danielgatis/rembg . This project directly invokes ONNX Runtime; it does not require installing rembg.
- **OpenCV** — Apache-2.0; headless Python distribution: https://github.com/opencv/opencv-python .
- **ONNX Runtime** — MIT: https://github.com/microsoft/onnxruntime .
- **NumPy** — BSD-3-Clause: https://github.com/numpy/numpy .
- **Pillow** — HPND: https://github.com/python-pillow/Pillow .

Dependency license texts are included with the respective installed distributions. Additional transitive dependencies retain their own licenses. Messenger, Facebook, Chrome and Edge are trademarks of their respective owners; this project is not affiliated with Meta, Google or Microsoft.
