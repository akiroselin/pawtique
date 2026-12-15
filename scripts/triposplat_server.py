#!/usr/bin/env python3
"""
Local TripoSplat FastAPI Bridge for PawTique Virtual Pet Studio
===============================================================

Runs VAST-AI-Research/TripoSplat on your own NVIDIA GPU (>= 8 GB VRAM)
and exposes `/health` and `/generate` for PawTique's `/virtual-pet` page.

Quickstart (on your local GPU machine):
---------------------------------------
1. Clone TripoSplat & download weights (~7 GB):
   git clone https://github.com/VAST-AI-Research/TripoSplat.git
   cd TripoSplat
   pip install torch torchvision --index-url https://download.pytorch.org/whl/cu124
   pip install numpy safetensors pillow tqdm fastapi uvicorn huggingface_hub
   hf download VAST-AI/TripoSplat --local-dir ckpts/

2. Start this bridge pointing at your TripoSplat folder:
   TRIPOSPLAT_DIR=/path/to/TripoSplat python3 scripts/triposplat_server.py

3. Connect from PawTique:
   - Local Next.js dev: http://127.0.0.1:8008
   - Remote Vercel preview: run `cloudflared tunnel --url http://127.0.0.1:8008`
     and paste the `https://*.trycloudflare.com` URL into PawTique's「3D 高斯」panel!
"""

import base64
import io
import os
import sys
import tempfile
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

TRIPOSPLAT_DIR = Path(os.environ.get("TRIPOSPLAT_DIR", "./TripoSplat")).resolve()
CKPT_DIR = Path(os.environ.get("TRIPOSPLAT_CKPT_DIR", str(TRIPOSPLAT_DIR / "ckpts"))).resolve()
PORT = int(os.environ.get("PORT", "8008"))

if TRIPOSPLAT_DIR.exists() and str(TRIPOSPLAT_DIR) not in sys.path:
    sys.path.insert(0, str(TRIPOSPLAT_DIR))

app = FastAPI(title="PawTique Local TripoSplat Server", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_model = None
_device = "cpu"


def load_model():
    global _model, _device
    if _model is not None:
        return _model

    import torch  # type: ignore

    _device = "cuda" if torch.cuda.is_available() else "cpu"
    try:
        from triposplat import TripoSplat  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            f"Cannot import `triposplat` from {TRIPOSPLAT_DIR}. "
            "Set TRIPOSPLAT_DIR to your cloned VAST-AI-Research/TripoSplat repository."
        ) from exc

    if not CKPT_DIR.exists():
        raise RuntimeError(
            f"Weights directory not found at {CKPT_DIR}. "
            "Run: hf download VAST-AI/TripoSplat --local-dir ckpts/"
        )

    _model = TripoSplat.from_pretrained(str(CKPT_DIR)).to(_device)
    return _model


class GenerateRequest(BaseModel):
    image_base64: str
    num_gaussians: int = 65536
    output_format: Literal["splat", "ply"] = "splat"


@app.get("/health")
def health():
    import torch  # type: ignore

    return {
        "ok": True,
        "device": "cuda" if torch.cuda.is_available() else "cpu",
        "model_loaded": _model is not None,
        "triposplat_dir": str(TRIPOSPLAT_DIR),
        "ckpt_exists": CKPT_DIR.exists(),
    }


@app.post("/generate")
def generate(req: GenerateRequest):
    from PIL import Image  # type: ignore

    raw_b64 = req.image_base64.strip()
    if raw_b64.startswith("data:") and "," in raw_b64:
        raw_b64 = raw_b64.split(",", 1)[1]

    try:
        img_bytes = base64.b64decode(raw_b64)
        image = Image.open(io.BytesIO(img_bytes))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image payload: {exc}") from exc

    try:
        model = load_model()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    num_gs = max(32768, min(262144, int(req.num_gaussians)))
    ext = "ply" if req.output_format == "ply" else "splat"

    with tempfile.TemporaryDirectory() as tmpdir:
        out_path = Path(tmpdir) / f"pet.{ext}"
        try:
            # Official VAST-AI-Research/TripoSplat inference API
            gs = model(image, num_gaussians=num_gs)
            if ext == "ply" and hasattr(gs, "save_ply"):
                gs.save_ply(str(out_path))
            elif ext == "splat" and hasattr(gs, "save_splat"):
                gs.save_splat(str(out_path))
            elif hasattr(model, "save_ply") and ext == "ply":
                model.save_ply(gs, str(out_path))
            elif hasattr(model, "save_splat") and ext == "splat":
                model.save_splat(gs, str(out_path))
            else:
                # Fallback: save PLY if splat helper differs in newer TripoSplat commits
                out_path = Path(tmpdir) / "pet.ply"
                gs.save_ply(str(out_path))
                ext = "ply"
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"TripoSplat inference failed: {exc}") from exc

        data = out_path.read_bytes()

    return Response(
        content=data,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'inline; filename="pet-twin.{ext}"',
            "X-Splat-Format": ext,
        },
    )


if __name__ == "__main__":
    import uvicorn  # type: ignore

    print(f"[PawTique TripoSplat Bridge] Listening on http://0.0.0.0:{PORT}")
    print(f"  TRIPOSPLAT_DIR = {TRIPOSPLAT_DIR}")
    print(f"  CKPT_DIR       = {CKPT_DIR}")
    uvicorn.run(app, host="0.0.0.0", port=PORT)
