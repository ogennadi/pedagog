# Put the note pages after the code they annotate and number the pages:
#   python note-pages.py in.pdf out.pdf notes.pdf anchors.json
# Used by print-engine.js. Needs PyMuPDF (pip install pymupdf).
# Note page k (from notes.pdf) goes right after the first page whose text contains anchors[k]; notes that
# annotate the same page keep their order. Pages are numbered in their final order, the title page unnumbered.
import json
import re
import sys
import pymupdf

FONT = "C:/Windows/Fonts/cambria.ttc"
GREY = (0.33, 0.33, 0.33)
TOP_MARGIN = 0.7 * 72  # the @page top margin in print-engine.js; Chrome measures link targets from it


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


def place_notes(source, anchors):
    """The notes after each source page, {page: [k, ...]}."""
    texts = [squash(source[i].get_text()) for i in range(source.page_count)]
    after = {}
    for k, anchor in enumerate(anchors):
        found = next((i for i in range(1, len(texts)) if squash(anchor) in texts[i]), None)
        if found is None:
            print(f"warning: no page contains {anchor!r}; note {k + 1} left out", file=sys.stderr)
            continue
        after[found] = after.get(found, []) + [k]
    return after


def main(source_path, target_path, notes_path, anchors_path):
    source = pymupdf.open(source_path)
    notes = pymupdf.open(notes_path)
    anchors = json.load(open(anchors_path, encoding="utf-8"))
    if notes.page_count != len(anchors):
        sys.exit(f"{notes_path} has {notes.page_count} pages for {len(anchors)} notes: a note overflows its page")
    after = place_notes(source, anchors)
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
            target.insert_pdf(notes, from_page=k, to_page=k, start_at=i + 1)
    moved = lambda i: i + sum(len(ks) for j, ks in after.items() if j < i)
    for i, link in internal:
        to = link["to"]
        if link["kind"] == pymupdf.LINK_NAMED:  # Chrome's target is upward from the top margin
            to = pymupdf.Point(0, source[link["page"]].rect.height + TOP_MARGIN - to.y - 2)
        target[moved(i)].insert_link({"kind": pymupdf.LINK_GOTO, "from": link["from"],
                                      "page": moved(link["page"]), "to": to})
    for p in range(1, target.page_count):
        number(target[p], p + 1, font)
    placed, shift = [], 0
    for i in sorted(after):
        for k in after[i]:
            shift += 1
            placed.append(f"{anchors[k]!r} p{i + 1 + shift}")
    target.set_metadata({**source.metadata, "title": "Pedagog: engine.ts"})
    target.save(target_path, garbage=3, deflate=True)
    print(f"wrote {target_path} ({target.page_count} pages); notes: {', '.join(placed)}")


if __name__ == "__main__":
    main(*sys.argv[1:5])
