"""Layout report for a printed engine PDF, as text, so pages can be checked without looking at them.

  python extra/tools/lint-pdf.py [pdf] [--pages 110-125]

Flags content past the bottom margin, sliver pages (a little spill-over), mostly empty pages, and figure or
listing captions on two pages before the back-matter indexes. --pages also prints each page's outline: fill, headings, figures.
"""
import re
import sys

import pymupdf

MARGIN = 0.55 * 72  # top and bottom, as in print-engine.js
SLIVER, SPARSE = 0.2, 0.45


def page_info(page):
    page.set_rotation(0)  # the sideways book is rotated; measure in its landscape frame
    height = page.rect.height
    top, bottom = MARGIN, height - MARGIN
    lowest, highest, over, heads, refs = top, bottom, False, [], []
    for block in page.get_text("dict")["blocks"]:
        y0, y1 = block["bbox"][1], block["bbox"][3]
        spans = [s for line in block.get("lines", []) for s in line["spans"]]
        text = "".join(s["text"] for s in spans).strip()
        if y1 <= top + 1 or (y0 >= bottom - 1 and re.fullmatch(r"\d+", text)):
            continue  # running header, page number
        if y0 >= bottom + 2:
            over = True
        lowest, highest = max(lowest, y1), min(highest, y0)
        if spans and max(s["size"] for s in spans) >= 16:
            heads.append(text[:50])
        caption = re.match(r"(Fig\.|Listing)\s*(\d+)\b", text.replace("\u00a0", " "))
        if caption:
            refs.append(f"{caption[1]} {caption[2]}")
    for drawing in page.get_drawings():
        rect = drawing["rect"]
        if rect.y0 <= top + 1 or rect.height < 0.5 and rect.y0 >= bottom - 1:
            continue
        if rect.x0 <= 0.5 or rect.x1 >= page.rect.width - 0.5 or rect.y1 >= height - 0.5:
            continue  # a note or index page's frame edge or tab
        if rect.x0 >= 0.8 * page.rect.width and rect.y1 >= bottom:
            continue  # the tombstone after the last line of code, in the bottom-right corner
        if rect.y1 >= bottom + 2:
            over = True
        lowest, highest = max(lowest, min(rect.y1, height)), min(highest, rect.y0)
    fill = max(0.0, (lowest - top) / (bottom - top))
    return {"fill": fill, "over": over, "heads": heads, "refs": refs, "empty": highest >= lowest}


def main():
    args = sys.argv[1:]
    pages = None
    if "--pages" in args:
        spec = args[args.index("--pages") + 1]
        args = [a for a in args if a not in ("--pages", spec)]
        first, _, last = spec.partition("-")
        pages = range(int(first), int(last or first) + 1)
    doc = pymupdf.open(args[0] if args else "print/engine-6x9-side.pdf")
    infos = [page_info(page) for page in doc]
    back = next((n for n, info in enumerate(infos, 1)
                 if any(re.match(r"(Listings|Figures|Positions|Index)\b", h) for h in info["heads"])), len(infos) + 1)
    seen, problems = {}, []
    for n, info in enumerate(infos, 1):
        if n < back:
            for ref in dict.fromkeys(info["refs"]):
                seen.setdefault(ref, []).append(n)
        following = infos[n] if n < len(infos) else None
        if info["over"]:
            problems.append(f"p{n}: content past the bottom margin")
        if not info["empty"] and info["fill"] < SLIVER and not info["heads"] and n > 1:
            problems.append(f"p{n}: sliver, {info['fill']:.0%} full")
        elif info["fill"] < SPARSE and following and not following["heads"] and not info["empty"] and n > 1:
            problems.append(f"p{n}: {info['fill']:.0%} full, next page has no heading")
    for ref, where in seen.items():
        if len(where) > 1:
            problems.append(f"{ref} on pages {', '.join(map(str, where))}")
    print(f"{len(doc)} pages; {len(problems)} problems")
    for problem in problems:
        print("  " + problem)
    for n in pages or []:
        info = infos[n - 1]
        what = "; ".join(info["heads"] + sorted(set(info["refs"]), key=info["refs"].index))
        print(f"p{n} {info['fill']:.0%}{' OVER' if info['over'] else ''} {what}")


main()
