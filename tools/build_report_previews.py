"""Build presentation evidence from bundled PDFs (build-time dependency: PyMuPDF)."""
from pathlib import Path
import hashlib
import json
import pymupdf

ROOT = Path(__file__).resolve().parents[1] / "presentation"
reviews = json.loads((ROOT / "data/public-reviews.js").read_text().removeprefix("window.PUBLIC_REVIEWS=").removesuffix(";"))
out = ROOT / "reports/previews"
out.mkdir(exist_ok=True)
manifest = {}
for bridge, item in reviews.items():
    source = ROOT / "reports" / item["file"]
    with pymupdf.open(source) as doc:
        page = doc[item["page"] - 1]
        quote = " ".join(item["quote"].split())
        text = " ".join(page.get_text().split())
        assert text.count(quote) == 1, f"Expected one exact passage on {source.name} page {item['page']}"
        boxes = page.search_for(quote)
        assert boxes and page.rotation == 0
        highlighted = " ".join(" ".join(page.get_textbox(box).split()) for box in boxes)
        assert highlighted == quote, f"Highlight text differs on {bridge}: {highlighted}"
        area = pymupdf.Rect(boxes[0])
        for box in boxes:
            area |= box
            page.draw_rect(box, color=None, fill=(1, .78, .12), fill_opacity=.32, overlay=True)
        crop = pymupdf.Rect(area.x0-16, area.y0-30, area.x1+16, area.y1+18) & page.rect
        for view, clip in [('full',page.rect), ('focus',crop)]:
            pix = page.get_pixmap(matrix=pymupdf.Matrix(2,2), clip=clip, alpha=False)
            pix.save(out / f"{bridge}-{view}.png")
        manifest[bridge] = dict(ticket=item["id"], pdf=item["file"], page=item["page"],
                                sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                                boxes=[list(box) for box in boxes])
        print(item['id'], 'page',item['page'],len(boxes),'verified regions')
(out / 'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n')
