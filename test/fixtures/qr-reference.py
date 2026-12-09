"""Write qr-reference.json, the fingerprints test/qr.test.js holds src/qr.js to.

Each fingerprint is of a code drawn by an independent encoder, the `qrcode`
package 8.2, under one forced mask. It is a test-time tool only:

    python3 -m venv /tmp/qrref && /tmp/qrref/bin/pip install qrcode==8.2
    /tmp/qrref/bin/python test/fixtures/qr-reference.py \
        test/fixtures/qr-reference.json

segno is no reference here: it writes a zero byte after the terminator,
which the standard's worked example does not.
"""

import hashlib
import json
import sys

import qrcode
from qrcode.util import MODE_8BIT_BYTE, QRData

# Versions 1, 3, 7, 12 and 20: one block, then the first version bits,
# blocks of two lengths, a 16-bit count and several alignment patterns.
TEXTS = [
    "Tally",
    "SMSTO::Change to the job: tile, $450.",
    "SMSTO::" + "Change to the job: tile, $450. " * 4 + "Thanks!",
    "Déplacer l’évier 🚰 " * 13,
    "SMSTO:+15550100:" + "Approved: sink, $450.50. " * 33,
]
MASKS = range(8)


def fingerprint(matrix: list[list[bool]]) -> str:
    bits = "".join("1" if dark else "0" for row in matrix for dark in row)
    return hashlib.sha256(bits.encode()).hexdigest()[:16]


def drawn(text: str, mask: int) -> qrcode.QRCode:
    code = qrcode.QRCode(
        error_correction=qrcode.constants.ERROR_CORRECT_L,
        mask_pattern=mask,
        border=0,
    )
    code.add_data(QRData(text.encode("utf-8"), mode=MODE_8BIT_BYTE))
    code.make(fit=True)
    return code


def case(text: str) -> dict[str, object]:
    codes = [drawn(text, mask) for mask in MASKS]
    return {
        "version": codes[0].version,
        "text": text,
        "masks": [fingerprint(code.get_matrix()) for code in codes],
    }


if __name__ == "__main__":
    with open(sys.argv[1], "w", encoding="utf-8") as out:
        json.dump([case(text) for text in TEXTS], out, ensure_ascii=False, indent=2)
