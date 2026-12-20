"""Offline multilingual E5 for BYA. A private Unix socket carries one JSON line per request."""
import argparse
import hashlib
import json
import os
from collections import OrderedDict
from pathlib import Path
import socketserver

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


def verified(path, digest):
    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != digest:
            raise ValueError("Unexpected model checksum")
    return str(path)


class Encoder:
    def __init__(self, root):
        self.tokenizer = Tokenizer.from_file(verified(
            root / "tokenizer.json", "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"))
        self.tokenizer.enable_truncation(max_length=256)
        self.tokenizer.enable_padding(pad_id=1, pad_token="<pad>")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 4
        self.model = ort.InferenceSession(verified(
            root / "onnx/model_quantized.onnx", "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193"),
            options, providers=["CPUExecutionProvider"])
        self.cache = OrderedDict()

    def encode(self, texts):
        if not isinstance(texts, list) or not 2 <= len(texts) <= 257 or not all(
            isinstance(t, str) and 0 < len(t) <= 700 for t in texts
        ):
            raise ValueError("Invalid batch")
        keys = [hashlib.sha256(t.encode()).digest() for t in texts]
        result = [None] + [self.cache.get(k) for k in keys[1:]]
        missing = sorted((i for i, v in enumerate(result) if v is None),
                         key=lambda i: len(texts[i]))
        for start in range(0, len(missing), 8):
            group = missing[start:start + 8]
            tokens = self.tokenizer.encode_batch([
                ("query: " if i == 0 else "passage: ") + texts[i] for i in group])
            fields = {"input_ids": "ids", "attention_mask": "attention_mask",
                      "token_type_ids": "type_ids"}
            inputs = {x.name: np.array([getattr(t, fields[x.name]) for t in tokens],
                                       dtype=np.int64) for x in self.model.get_inputs()}
            hidden = self.model.run(None, inputs)[0]
            mask = inputs["attention_mask"][:, :, None]
            pooled = (hidden * mask).sum(1) / mask.sum(1)
            for i, row in zip(group, pooled):
                result[i] = (row / np.linalg.norm(row)).astype('<f4')
                if i:
                    self.cache[keys[i]] = result[i]
                    if len(self.cache) > 8192:
                        self.cache.popitem(last=False)
        return np.stack(result).tobytes()


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(8)
        data = json.loads(self.rfile.readline(1024 * 1024))
        self.wfile.write(self.server.encoder.encode(data))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("model", type=Path)
    parser.add_argument("socket", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    encoder = Encoder(args.model)
    with socketserver.UnixStreamServer(str(args.socket), Handler) as server:
        server.encoder = encoder
        try:
            server.serve_forever()
        finally:
            args.socket.unlink(missing_ok=True)
