# Put the note pages after the code they annotate and number the pages:
#   python note-pages.py in.pdf out.pdf notes.pdf anchors.json [pages.json]
# Used by print-engine.js. Needs PyMuPDF (pip install pymupdf).
# Note page k (from notes.pdf) goes right after the first page whose text contains anchors[k], or after a later
# page if that one ends inside a declaration; notes that
# annotate the same page keep their order. Pages are numbered in their final order, the title page unnumbered.
import json
import re
import sys
import pymupdf

FONT = "C:/Windows/Fonts/cambria.ttc"
GREY = (0.33, 0.33, 0.33)
TOP_MARGIN = 0.7 * 72  # the @page top margin in print-engine.js; Chrome measures link targets from it
LINE_HEIGHT = 10.5  # one line of code, in points
RIGHT_MARGIN = 0.6 * 72
# Each can be overridden by anchors.json ("top", "lineHeight", "right") for another page size.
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


def squash(text):
    return re.sub(r"\s+", "", text)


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


def place_notes(source, anchors, lines, clean):
    """The notes after each source page, {page: [k, ...]}. A note goes after the page with its anchor, or
    after a later page if that one ends inside a declaration."""
    texts = [squash(source[i].get_text()) for i in range(source.page_count)]
    ends = page_ends(source, lines)
    clean = set(clean)
    after = {}
    for k, anchor in enumerate(anchors):
        found = next((i for i in range(1, len(texts)) if squash(anchor) in texts[i]), None)
        if found is None:
            print(f"warning: no page contains {anchor!r}; note {k + 1} left out", file=sys.stderr)
            continue
        while found + 1 < len(texts) and ends[found] is not None and ends[found] not in clean:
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
    size = lambda k: spans[k][1] - spans[k][0] + 1
    after = place_notes(source, anchors, anchors_file["lines"], anchors_file["clean"])
    try:
        font = pymupdf.Font(fontfile=FONT)
    except Exception:
        font = pymupdf.Font("tiro")
    # Chrome writes the index-to-code links as named destinations, which insert_pdf drops; keep them as
    # links to (source page, point) and put them back once the note pages have shifted the code pages.
    internal = [(i, link) for i in range(source.page_count) for link in source[i].get_links()
                if link["kind"] in (pymupdf.LINK_GOTO, pymupdf.LINK_NAMED) and link.get("page", -1) >= 0]
    target = pymupdf.open()
    target.insert_pdf(source, links=False)
    for i in sorted(after, reverse=True):
        for k in reversed(after[i]):
            target.insert_pdf(notes, from_page=spans[k][0], to_page=spans[k][1], start_at=i + 1)
    moved = lambda i: i + sum(size(k) for j, ks in after.items() if j < i for k in ks)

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
    note_at = {k: moved(i) + 1 + sum(size(e) for e in ks[:p]) for i, ks in after.items() for p, k in enumerate(ks)}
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
        number(target[p], p + 1, font)
    placed = [f"{anchors[k]!r} p{note_at[k] + 1}" for i in sorted(after) for k in after[i]]
    if anchors_file.get("sideways"):
        # Landscape code pages in a portrait book: turn them so the top of the code faces the spine.
        for page in target:
            if page.rect.width > page.rect.height:
                page.set_rotation(270)
    target.set_metadata({**source.metadata, "title": "Pedagog: engine.ts"})
    target.save(target_path, garbage=3, deflate=True)
    print(f"wrote {target_path} ({target.page_count} pages); notes: {', '.join(placed)}")


if __name__ == "__main__":
    main(*sys.argv[1:6])
