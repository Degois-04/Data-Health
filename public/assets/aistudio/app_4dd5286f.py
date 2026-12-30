import hmac, io, json, math, os, subprocess, tempfile
from pathlib import Path
from xml.sax.saxutils import escape

import pandas as pd
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import Response
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

app = FastAPI()
HERE = Path(__file__).parent
MAX_BYTES = 10_000_000


@app.post("/report")
def report(file: UploadFile = File(...), x_service_key: str = Header("")):
    key = os.environ.get("SERVICE_KEY", "")
    if not key or not hmac.compare_digest(x_service_key.encode(), key.encode()):
        raise HTTPException(401, "Not allowed")

    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File too large")

    # Files are deleted automatically when this block ends
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "clean.csv"
        path.write_bytes(data)
        try:
            df = pd.read_csv(path, encoding="utf-8-sig")
        except (ValueError, UnicodeDecodeError):
            raise HTTPException(422, "Could not read the CSV")

        num = df.select_dtypes("number").dropna(axis=1, how="all")
        if num.empty:
            raise HTTPException(422, "No numeric columns to analyse")

        try:
            r = subprocess.run(["Rscript", str(HERE / "check.R"), str(path)],
                               capture_output=True, text=True, timeout=60, check=True)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            raise HTTPException(500, "R check failed")
        r_result = json.loads(r.stdout)

    if r_result["rows"] != len(df):
        raise HTTPException(409, "Python and R row counts differ")
    for col in num.columns:
        r_total = r_result["totals"].get(col)
        if r_total is None or not math.isclose(num[col].sum(), r_total, rel_tol=1e-9, abs_tol=1e-6):
            raise HTTPException(409, f"Python and R disagree on column: {col}")

    styles = getSampleStyleSheet()
    cell = styles["BodyText"]
    rows = [["Column", "Count", "Missing", "Total", "Average", "Median"]]
    for col in num.columns:
        s = num[col]
        rows.append([Paragraph(escape(str(col)), cell), int(s.count()), int(s.isna().sum()),
                     f"{s.sum():,.2f}", f"{s.mean():,.2f}", f"{s.median():,.2f}"])
    table = Table(rows, repeatRows=1, colWidths=[130, 45, 50, 95, 75, 75])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#065f46")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))

    out = io.BytesIO()
    SimpleDocTemplate(out, leftMargin=36, rightMargin=36).build([
        Paragraph("Data Analysis Report", styles["Title"]),
        Paragraph(f"{len(df):,} rows and {len(df.columns)} columns. "
                  "Row count and column totals were matched between Python and R.", cell),
        Spacer(1, 12),
        table,
    ])
    return Response(out.getvalue(), media_type="application/pdf")
