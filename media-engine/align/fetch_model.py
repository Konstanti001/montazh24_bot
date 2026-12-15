#!/usr/bin/env python3
"""Скачивает модель разметки (wav2vec2 на арабских буквах, Apache-2.0) в папку из аргумента. Ревизия закреплена."""
import sys

from huggingface_hub import snapshot_download

REPO = "jonatasgrosman/wav2vec2-large-xlsr-53-arabic"
REVISION = "af46c2d8531b8dcbb5e23b952f739b372c2e5d2d"  # проверено Align check 2026-12-15

path = snapshot_download(REPO, revision=REVISION, local_dir=sys.argv[1],
                         allow_patterns=["config.json", "vocab.json", "preprocessor_config.json", "special_tokens_map.json",
                                         "tokenizer_config.json", "pytorch_model.bin"])
print("model in", path)
try:
    from huggingface_hub import HfApi
    print(f"::notice title=model revision::{REPO} {HfApi().model_info(REPO, revision=REVISION).sha}")
except Exception as e:  # noqa: BLE001
    print("revision unknown", e)
