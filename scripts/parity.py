"""Optional differential test. Run python scripts/parity.py /path/to/csv-diff
with dictdiffer==0.9.0 installed and the upstream repository checked out at
26903b74eefcd65be761810f51b0e55c033bde66. No pip packages are used by the app.
"""

import csv
import io
import json
from pathlib import Path
import random
import subprocess
import sys

if len(sys.argv) != 2 or not (Path(sys.argv[1]) / "csv_diff" / "__init__.py").is_file():
    raise SystemExit(__doc__)

sys.path.insert(0, str(Path(sys.argv[1]).resolve()))
from csv_diff import compare, load_csv

rng = random.Random(872)
keys = ("9", "002", "1", "000", "C34", 'A,;\t"4', "{{id}}", "日本")
values = ("01", "hi, there", "hi; there", "🚀", " x ", " / ", "", "hi\tthere",
          '"yes"', "a\n\nb", "a\r\nb", "z,z", 'b"x', ".")


def table():
    fields = ["id", "a", "b", *rng.sample(("optional", "notes"), rng.randint(0, 2))]
    rng.shuffle(fields)
    buf = io.StringIO(newline="")
    writer = csv.writer(buf, delimiter=rng.choice([",", ";", "\t"]),
                        lineterminator=rng.choice(["\n", "\r", "\r\n"]), quoting=csv.QUOTE_ALL)
    writer.writerow(fields)
    for key in rng.sample(keys, rng.randint(1, len(keys))):
        writer.writerow([key if k == "id" else rng.choice(values) for k in fields])
    buf.seek(0)
    return buf.getvalue(), load_csv(buf, key="id", dialect=writer.dialect)


cases = []
for _ in range(500):
    left, before = table()
    right, after = table()
    expected = compare(before, after)
    # Upstream emits schema differences in set order. Rowshift also reports
    # the selected key and the count of unchanged rows.
    expected["columns_added"].sort()
    expected["columns_removed"].sort()
    expected["unchanged"] = len(after) - len(expected["added"]) - len(expected["changed"])
    expected["key"] = "id"
    cases.append([left, right, expected])

subprocess.run(["node", str(Path(__file__).with_suffix(".js"))],
               input=json.dumps(cases).encode("utf-8"), check=True)
