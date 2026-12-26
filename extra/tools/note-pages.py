# Put the note pages after the code they annotate and number the pages:
#   python note-pages.py in.pdf out.pdf notes.pdf anchors.json [pages.json]
# Used by print-engine.js. Needs PyMuPDF (pip install pymupdf).
# Note page k (from notes.pdf) goes right after the first page whose text contains anchors[k], or after a later
# page if that one ends inside a declaration; notes that
# annotate the same page keep their order. Pages are numbered in their final order, the title page unnumbered,
# and every page but the title and code pages (notes, indexes) gets a frame open at the spine and a grey tab on its
# outer edge. In a book (anchors.json "book") each section starts on an odd page, after a blank one if need be.
# The PDF gets bookmarks (sections, notes, subsections, indexes) for a viewer's sidebar.
import json
import os
import re
import sys
import pymupdf

FONT = "C:/Windows/Fonts/cambria.ttc"
GREY = (0.33, 0.33, 0.33)
TOP_MARGIN = 0.7 * 72  # the @page top margin in print-engine.js; Chrome measures link targets from it
LINE_HEIGHT = 10.5  # one line of code, in points
RIGHT_MARGIN = 0.6 * 72
# Each can be overridden by anchors.json ("top", "lineHeight", "right") for another page size.
FRAME_INSET, FRAME_WIDTH, TAB_HEIGHT, TAB_GREY = 0.15 * 72, 0.5, 0.8 * 72, (0.55, 0.55, 0.55)
KING = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "vendor", "pieces", "cburnett", "bK.svg")
TOMB_SIZE = 0.6 * 72
MARK = "NOTESTARTMARK"  # print-engine.js starts each note with it, in white: how a note longer than a page is found


def note_spans(notes, count, multipage):
    """Each note's (first, last) page in notes.pdf, with the start marks removed."""
    starts = []
    for p, page in enumerate(notes):
        hits = page.search_for(MARK)
        if hits:
            starts.append(p)
            for rect in hits:
                page.add_redact_annot(rect)
            page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE)
    if len(starts) != count or (not multipage and notes.page_count != count):
        sys.exit(f"notes.pdf has {notes.page_count} pages and {len(starts)} note starts for {count} notes: "
                 "a note overflows its page")
    return [(s, e - 1) for s, e in zip(starts, starts[1:] + [notes.page_count])]


def number(page, n, font):
    text = str(n)
    width = font.text_length(text, fontsize=9)
    rect = page.rect
    page.wrap_contents()  # Chrome's page content can leave a clip in force
    writer = pymupdf.TextWriter(rect, color=GREY)
    writer.append(((rect.width - width) / 2, rect.height - 0.4 * 72), text, font=font, fontsize=9)
    writer.write_text(page)


def is_index(page):
    """Whether the page's running head is "Index" (the listings, figures, positions and declarations indexes)."""
    head = page.get_text("text", clip=pymupdf.Rect(0, 0, page.rect.width, TOP_MARGIN - 4))
    return "Index" in head.split()


def line_range(page):
    """The first and last source lines on a code page, from its line numbers, or None if it has none. Where only
    some lines are numbered (every fifth, in a book size), the ends are counted from the nearest number."""
    rows, numbered = [], []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            text = "".join(span["text"] for span in line["spans"])
            if line["spans"][0]["font"].startswith("Consolas") and line["bbox"][0] < 60 and line["bbox"][1] > TOP_MARGIN - 4:
                rows.append(line["bbox"][1])
                if text[:4].strip().isdigit():
                    numbered.append((line["bbox"][1], int(text[:4])))
    if not numbered:
        return None
    rows.sort()
    numbered.sort()
    first = numbered[0][1] - round((numbered[0][0] - rows[0]) / LINE_HEIGHT)
    last = numbered[-1][1] + round((rows[-1] - numbered[-1][0]) / LINE_HEIGHT)
    return first, last


def head_range(page, lines, font):
    """Writes "lines first–last" in the running head, just before the section's name, like a dictionary's guide
    words: a reader looking up a line number can flip by the heads."""
    head = [span for block in page.get_text("dict", clip=pymupdf.Rect(page.rect.width / 2, 0, page.rect.width, TOP_MARGIN - 4))["blocks"]
            for line in block.get("lines", []) for span in line["spans"] if span["text"].strip()]
    text = f"lines {lines[0]}\u2013{lines[1]}" if lines[0] != lines[1] else f"line {lines[0]}"
    size = head[0]["size"] if head else 9
    if head:
        text += "  \u00b7  "
    end = min(span["bbox"][0] for span in head) if head else page.rect.width - RIGHT_MARGIN
    y = head[0]["origin"][1] if head else TOP_MARGIN / 2
    page.wrap_contents()
    writer = pymupdf.TextWriter(page.rect, color=GREY)
    writer.append((end - font.text_length(text, fontsize=size), y), text, font=font, fontsize=size)
    writer.write_text(page)


def frame(page, outer_right):
    """A note or index page's mark: a hairline on three sides, open at the spine, and a short grey tab on the
    outer edge, seen when the book is flipped through. Laid out on the page as seen (after any rotation), then
    turned back into the page's own coordinates."""
    seen, m = page.rect, FRAME_INSET
    outer, inner = (seen.width - m, m) if outer_right else (m, seen.width - m)
    corners = [(inner, m), (outer, m), (outer, seen.height - m), (inner, seen.height - m)]
    page.draw_polyline([pymupdf.Point(x, y) * page.derotation_matrix for x, y in corners],
                       color=TAB_GREY, width=FRAME_WIDTH, closePath=False)
    x = seen.width - m if outer_right else 0
    y = (seen.height - TAB_HEIGHT) / 2
    rect = pymupdf.Rect(x, y, x + m, y + TAB_HEIGHT) * page.derotation_matrix
    page.draw_rect(rect, color=None, fill=TAB_GREY, width=0)


def tombstone(page, margins):
    """The end of the program: a toppled king (the chess sign for resigning) centred in the blank space below
    the last line of code on the last code page. Call it before the page is turned."""
    svg = open(KING, "rb").read()
    king = pymupdf.open("pdf", pymupdf.open(stream=svg, filetype="svg").convert_to_pdf())
    top, right, bottom, left = margins
    body = pymupdf.Rect(left, top, page.rect.width - right, page.rect.height - bottom)
    inside = lambda r: r.y0 >= body.y0 - 4 and r.y1 <= body.y1 + 2
    rects = [pymupdf.Rect(line["bbox"]) for block in page.get_text("dict")["blocks"]
             for line in block.get("lines", [])] + [d["rect"] for d in page.get_drawings()]
    lowest = max((r.y1 for r in rects if inside(r)), default=body.y0)
    x, y, half = (body.x0 + body.x1) / 2, (lowest + body.y1) / 2, TOMB_SIZE / 2
    page.show_pdf_page(pymupdf.Rect(x - half, y - half, x + half, y + half), king, 0, rotate=-90)


def squash(text):
    return re.sub(r"\s+", "", text)


def headings(page, low, high):
    """The text of each line on the page set at low to high points (code is smaller), as read."""
    found = []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            spans = [s for s in line["spans"] if s["text"].strip()]
            if spans and low <= max(s["size"] for s in spans) <= high:
                text = re.sub(r"\s+", " ", "".join(s["text"] for s in line["spans"])).strip()
                found.append(re.sub(r" ([,.:;])", r"\1", text.replace("\u00a0", " ")))
    return found


def outline(target, order):
    """The PDF's bookmarks, shown in a viewer's sidebar: the contents, each section (S0..S6) with its notes and
    subsections under it, then the indexes. Each opens at the top of its page."""
    toc = [[1, "Contents", 1]]
    # A heading set as a comment ("/* S0 Constants line 1 */") is bookmarked without its comment marks.
    clean = lambda title: re.sub(r"^/\*\s*|\s*\*/$", "", title)
    add = lambda level, title, p: toc.append([level, clean(title), p]) if clean(title) != toc[-1][1] else None
    for p, (kind, key, n) in enumerate(order):
        if p == 0 or kind == "blank":
            continue
        for title in headings(target[p], 15, 30):
            add(1 if kind == "code" else 2, title, p + 1)
        if kind == "code":
            for title in headings(target[p], 12.5, 14):
                if not title.startswith("Fig."):
                    add(2, title, p + 1)
    target.set_toc(toc)
    target.xref_set_key(target.pdf_catalog(), "PageMode", "/UseOutlines")


def page_ends(source, lines):
    """The source line number each page's code ends on, or None where the page ends in prose or has no code."""
    ends = []
    for page in source:
        rows, other = [], []
        for block in page.get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                text = "".join(span["text"] for span in line["spans"])
                y = line["bbox"][1]
                code = line["spans"][0]["font"].startswith("Consolas") and line["bbox"][0] < 60
                (rows if code else other).append((y, text))
        body = [y for y, _ in other if 40 < y < page.rect.height - 60]
        numbered = [(y, int(t[:4])) for y, t in rows if t[:4].strip().isdigit()]
        if not rows or not numbered or (body and max(body) > rows[-1][0]):
            ends.append(None)
            continue
        rows.sort()
        y_last, text = rows[-1]
        y_n, n = numbered[-1]
        guess = n + round((y_last - y_n) / LINE_HEIGHT)
        shown = {text.strip(), text[4:].strip()}
        matches = [m for m in range(guess - 3, guess + 4) if 0 < m <= len(lines) and lines[m - 1].strip() in shown]
        ends.append(min(matches, key=lambda m: abs(m - guess)) if matches else None)
    return ends


def prose_edges(source):
    """For each page, whether it starts and whether it ends in a section's prose (not code, not a heading)."""
    edges = []
    for page in source:
        lines = [line for block in page.get_text("dict")["blocks"] for line in block.get("lines", [])
                 if line["spans"] and "".join(s["text"] for s in line["spans"]).strip()]
        left = min((line["bbox"][0] for line in lines), default=0)  # the running head starts at the margin
        body = sorted(((line["bbox"][1], line["bbox"][0], line["spans"][0]) for line in lines
                       if line["bbox"][1] > TOP_MARGIN - 4), key=lambda t: t[:2])
        code = lambda x, span: span["font"].startswith("Consolas") and x < left + 3
        prose = lambda x, span: not code(x, span) and span["size"] < 14 and not span["flags"] & 2
        edges.append((bool(body) and prose(body[0][1], body[0][2]), bool(body) and not code(body[-1][1], body[-1][2])))
    return edges


def section_starts(source):
    """The pages that open a section: those with a large "S<n>" heading."""
    return {i for i, page in enumerate(source) if i > 0 and any(
        re.fullmatch(r"S\d+", span["text"].strip()) and span["size"] >= 14
        for block in page.get_text("dict")["blocks"] for line in block.get("lines", []) for span in line["spans"])}


def place_notes(source, anchors, lines, clean):
    """The notes after each source page, {page: [k, ...]}. A note goes after the page with its anchor, or
    after a later page if that one ends inside a declaration or in prose that goes on over the page."""
    texts = [squash(source[i].get_text()) for i in range(source.page_count)]
    ends = page_ends(source, lines)
    edges = prose_edges(source)
    clean = set(clean)
    splits = lambda i: (ends[i] is not None and ends[i] not in clean) or (edges[i][1] and edges[i + 1][0])
    after = {}
    for k, anchor in enumerate(anchors):
        found = next((i for i in range(1, len(texts)) if squash(anchor) in texts[i]), None)
        if found is None:
            print(f"warning: no page contains {anchor!r}; note {k + 1} left out", file=sys.stderr)
            continue
        while found + 1 < len(texts) and splits(found):
            found += 1
        after[found] = after.get(found, []) + [k]
    return after


def main(source_path, target_path, notes_path, anchors_path, pages_path=None):
    source = pymupdf.open(source_path)
    notes = pymupdf.open(notes_path)
    anchors_file = json.load(open(anchors_path, encoding="utf-8"))
    global TOP_MARGIN, LINE_HEIGHT, RIGHT_MARGIN
    TOP_MARGIN = anchors_file.get("top", TOP_MARGIN)
    LINE_HEIGHT = anchors_file.get("lineHeight", LINE_HEIGHT)
    RIGHT_MARGIN = anchors_file.get("right", RIGHT_MARGIN)
    anchors = anchors_file["anchors"]
    spans = note_spans(notes, len(anchors), anchors_file.get("sideways", False))
    after =  place_notes(source, anchors, anchors_file["lines"], anchors_file["clean"])
    try:
        font = pymupdf.Font(fontfile=FONT)
    except Exception:
        font = pymupdf.Font("tiro")
    # Chrome writes the index-to-code links as named destinations, which insert_pdf drops; keep them as
    # links to (source page, point) and put them back once the note pages have shifted the code pages.
    internal = [(i, link) for i in range(source.page_count) for link in source[i].get_links()
                if link["kind"] in (pymupdf.LINK_GOTO, pymupdf.LINK_NAMED) and link.get("page", -1) >= 0]
    # The final order: each source page, then its notes. In a book a section opens on a right-hand (odd) page,
    # after a blank one if need be.
    book = anchors_file.get("book", False)
    starts = section_starts(source) if book else set()
    order = []
    for i in range(source.page_count):
        if i in starts and len(order) % 2 == 1:
            order.append(("blank", i, i))
        order.append(("code", i, i))
        order.extend(("note", k, n) for k in after.get(i, []) for n in range(spans[k][0], spans[k][1] + 1))
    target = pymupdf.open()
    for kind, key, n in order:
        if kind == "blank":
            target.new_page(width=source[n].rect.width, height=source[n].rect.height)
        else:
            target.insert_pdf(source if kind == "code" else notes, from_page=n, to_page=n, links=kind == "note")
    at = {(kind, key): p for p, (kind, key, _) in reversed(list(enumerate(order)))}
    moved = lambda i: at[("code", i)]

    def goto(link, rect):
        to = link["to"]
        if link["kind"] == pymupdf.LINK_NAMED:  # Chrome's target is upward from the top margin
            to = pymupdf.Point(0, source[link["page"]].rect.height + TOP_MARGIN - to.y - 2)
        return {"kind": pymupdf.LINK_GOTO, "from": rect, "page": moved(link["page"]), "to": to}

    for i, link in internal:
        target[moved(i)].insert_link(goto(link, link["from"]))
    # The notes' links to declarations, noteLink#L<line>, go where the code's own links to that line go.
    dests = {link.get("nameddest"): link for _, link in internal if link["kind"] == pymupdf.LINK_NAMED}
    note_link = anchors_file.get("noteLink")
    for p in range(target.page_count):
        for link in target[p].get_links():
            uri = link.get("uri") or ""
            if note_link and uri.startswith(note_link + "#"):
                target[p].delete_link(link)
                dest = dests.get(uri.split("#", 1)[1])
                if dest is None:
                    print(f"warning: no link target for {uri}", file=sys.stderr)
                else:
                    target[p].insert_link(goto(dest, link["from"]))
    # Where each note ended up (an index into target), and links to it from the rows that cite it by label.
    note_at = {k: at[("note", k)] for ks in after.values() for k in ks}
    for i in range(source.page_count):
        for block in source[i].get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                text = "".join(span["text"] for span in line["spans"]).replace("\xa0", " ").strip()
                for entry in anchors_file.get("links", []):
                    label, k = entry["label"], entry["k"]
                    if k in note_at and text.startswith(label) and not text[len(label):len(label) + 1].isdigit():
                        x0, y0, _, y1 = line["bbox"]
                        rect = pymupdf.Rect(x0, y0, source[i].rect.width - RIGHT_MARGIN, y1)
                        target[moved(i)].insert_link({"kind": pymupdf.LINK_GOTO, "from": rect,
                                                      "page": note_at[k], "to": pymupdf.Point(0, 0)})
    if pages_path:
        with open(pages_path, "w", encoding="utf-8") as out:
            json.dump([note_at[k] + 1 if k in note_at else None for k in range(len(anchors))], out)
    for p in range(1, target.page_count):
        if order[p][0] != "blank":
            number(target[p], p + 1, font)
    # Code pages (their running head starts "//") give their lines in the head.
    for p, (kind, key, _) in enumerate(order):
        if p > 0 and kind == "code" and source[key].get_text("text", clip=pymupdf.Rect(0, 0, source[key].rect.width / 2, TOP_MARGIN - 4)).strip().startswith("//"):
            if (lines := line_range(source[key])) is not None:
                head_range(target[p], lines, font)
    placed = [f"{anchors[k]!r} p{note_at[k] + 1}" for i in sorted(after) for k in after[i]]
    last = max(p for p, (kind, key, _) in enumerate(order) if kind == "code" and p > 0 and not is_index(source[key]))
    tombstone(target[last], (TOP_MARGIN, RIGHT_MARGIN, anchors_file.get("bottom", TOP_MARGIN),
                             anchors_file.get("left", RIGHT_MARGIN)))
    outline(target, order)
    if anchors_file.get("sideways"):
        # Landscape pages in a portrait book: turn them so the top of the code faces the spine.
        for page in target:
            if page.rect.width > page.rect.height:
                page.set_rotation(270)
    # A book's outer edge is on the right of odd pages and the left of even ones; a Letter printout's on the right.
    for p, (kind, key, _) in enumerate(order):
        if p > 0 and (kind == "note" or kind == "code" and is_index(source[key])):
            frame(target[p], not book or p % 2 == 0)
    target.set_metadata({**source.metadata, "title": "Pedagog: engine.ts"})
    target.save(target_path, garbage=3, deflate=True)
    print(f"wrote {target_path} ({target.page_count} pages); notes: {', '.join(placed)}")


if __name__ == "__main__":
    main(*sys.argv[1:6])
