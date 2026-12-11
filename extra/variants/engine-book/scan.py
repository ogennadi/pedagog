# A book page as text, the way a layout-keeping OCR reads it, and what the build and its check do with that:
#   python extra/variants/engine-book/scan.py stamp BOOK.pdf     the build: each code page's folio, "// 36 · 3f1a"
#   python extra/variants/engine-book/scan.py text BOOK.pdf OUT.txt   the whole book as text, pages split by \f
#   python extra/variants/engine-book/scan.py check BOOK.pdf     read the book back with unscan.js; the program
#       must be engine.ts's (comments and spacing aside), every page's checksum must match, and both must
#       print the same bench
# Lines are rebuilt from the glyphs' baselines; monospace glyphs keep their columns (from the left margin), so the
# code's indentation and its six-column line-number gutter survive. The checksum sits at the folio's baseline, by the
# right margin, so it reads as part of the folio's // comment. Needs PyMuPDF.
import collections
import json
import os
import re
import subprocess
import sys
import tempfile
import pymupdf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
UNSCAN = os.path.join(HERE, "unscan.js")
ENGINE = os.path.join(ROOT, "extra", "variants", "engine-two-knob", "engine-two-knob.ts")
FONT = "C:/Windows/Fonts/cambria.ttc"
GREY = (0.33, 0.33, 0.33)
MONO = 0.55  # a Consolas glyph's advance, in ems


def margins(page):
    """The page's left and right margins (print-engine.js): the gutter starts at the left one. Letter pages are
    wider than 7in, the 6x9 book's narrower."""
    return (0.7 * 72, 0.6 * 72) if page.rect.width > 7 * 72 else (0.5 * 72, 0.5 * 72)


def code_size(doc):
    """The code's size as printed (the browser may shrink a page to fit): the commonest Consolas size in the book.
    A page's own commonest can be the call trees'."""
    sizes = collections.Counter(round(span["size"], 2) for page in doc for block in page.get_text("dict")["blocks"]
                                for line in block.get("lines", []) for span in line["spans"]
                                for _ in span["text"] if span["font"].startswith("Consolas"))
    return sizes.most_common(1)[0][0] if sizes else 7.3


def page_text(page, code):
    left = margins(page)[0]
    items = []
    for block in page.get_text("rawdict")["blocks"]:
        for line in block.get("lines", []):
            for span in line["spans"]:
                chars = span["chars"]
                if not chars:
                    continue
                if span["font"].startswith("Consolas"):
                    items += [(c["origin"][1], c["origin"][0], c["c"], span["size"]) for c in chars]
                else:
                    items.append((chars[0]["origin"][1], chars[0]["origin"][0], "".join(c["c"] for c in chars), 0))
    width = MONO * code
    rows, out = [], []
    for item in sorted(items):
        if rows and item[0] - rows[-1][0][0] <= 2.5:
            rows[-1].append(item)
        else:
            rows.append([item])
    previous = None
    for row in rows:
        y = row[0][0]
        if previous is not None:
            out += [""] * max(0, min(3, round((y - previous) / (width / MONO * 1.17)) - 1))
        previous = y
        text = ""
        for _, x, s, mono in sorted(row, key=lambda item: item[1]):
            col = max(0, round((x - left) / width))
            if len(text) < col:
                text += " " * (col - len(text))
            elif not mono and text and not text.endswith(" "):
                text += " "
            text += s
        out.append(text.rstrip())
    return "\n".join(out)


def book_text(doc):
    code = code_size(doc)
    return "\f".join(page_text(page, code) for page in doc)


def unscan(text, *args):
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as f:
        f.write(text)
    try:
        return subprocess.run(["bun", UNSCAN, f.name, *args], capture_output=True, text=True, encoding="utf-8")
    finally:
        os.remove(f.name)


def stamp(path):
    doc = pymupdf.open(path)
    run = unscan(book_text(doc), "--crc")
    if run.returncode != 0:
        sys.exit(f"unscan.js --crc failed:\n{run.stderr}")
    crcs = json.loads(run.stdout)
    font = pymupdf.Font(fontfile=FONT)
    for p, crc in enumerate(crcs):
        if crc is None:
            continue
        page = doc[p]
        folio, check = f"// {p + 1}", f"checksum {crc}"
        y = page.rect.height - 0.4 * 72
        page.wrap_contents()
        writer = pymupdf.TextWriter(page.rect, color=GREY)
        writer.append(((page.rect.width - font.text_length(folio, fontsize=9)) / 2, y), folio, font=font, fontsize=9)
        writer.append((page.rect.width - margins(page)[1] - font.text_length(check, fontsize=7), y), check, font=font, fontsize=7)
        writer.write_text(page)
    doc.saveIncr() if doc.can_save_incrementally() else doc.save(path + ".tmp", garbage=3, deflate=True)
    doc.close()
    if os.path.exists(path + ".tmp"):
        os.replace(path + ".tmp", path)
    print(f"stamped {sum(c is not None for c in crcs)} code pages")


def bench(engine):
    run = subprocess.run(["bun", engine, "bench"], capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
    found = re.findall(r"^(\d+) nodes", run.stdout, re.M)
    return found[-1] if found else (run.stdout + run.stderr)[-300:]


def check(path):
    text = book_text(pymupdf.open(path))
    out = os.path.join(tempfile.gettempdir(), "pedagog-unscanned.ts")
    run = unscan(text, "--out", out, "--compare", ENGINE)
    print(run.stderr.strip())
    a, b = bench(ENGINE), bench(out)
    print(f"bench: engine.ts {a}, read back {b}")
    os.remove(out)
    return 0 if run.returncode == 0 and a == b else 1


if __name__ == "__main__":
    command, pdf, *rest = sys.argv[1:]
    if command == "stamp":
        stamp(pdf)
    elif command == "text":
        open(rest[0], "w", encoding="utf-8").write(book_text(pymupdf.open(pdf)))
    elif command == "check":
        sys.exit(check(pdf))
    else:
        sys.exit(f"unknown command {command}")
