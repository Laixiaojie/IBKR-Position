from pathlib import Path
from re import search
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from flask import Flask, jsonify, request, send_from_directory


HOST = "127.0.0.1"
PORT = 8000
BASE_DIR = Path(__file__).resolve().parent
SEND_REQUEST_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/SendRequest"
GET_STATEMENT_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement"

app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")


def fetch_text(url, params):
    query = urlencode(params)
    ibkr_request = Request(
        f"{url}?{query}",
        headers={
            "Accept": "application/xml,text/xml,text/plain,*/*",
            "User-Agent": "totalview-flex-proxy/1.0",
        },
        method="GET",
    )

    with urlopen(ibkr_request, timeout=30) as response:
        body = response.read()
        charset = response.headers.get_content_charset() or "utf-8"
        return body.decode(charset, errors="replace")


def extract_reference_code(xml_text):
    match = search(r"<ReferenceCode>\s*(\d+)\s*</ReferenceCode>", xml_text, flags=2)
    return match.group(1) if match else ""


def parse_number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return value


def parse_statement_text(statement_text):
    lines = [line.strip() for line in statement_text.splitlines() if line.strip()]
    if not lines:
        return []

    headers = [header.strip() for header in lines[0].split("|")]
    holdings = []

    for line in lines[1:]:
        values = [value.strip() for value in line.split("|")]
        row = dict(zip(headers, values))
        holdings.append(
            {
                "symbol": row.get("Symbol", ""),
                "quantity": parse_number(row.get("Quantity")),
                "markPrice": parse_number(row.get("MarkPrice")),
                "positionValue": parse_number(row.get("PositionValue")),
                "costBasisPrice": parse_number(row.get("CostBasisPrice")),
                "costBasisMoney": parse_number(row.get("CostBasisMoney")),
                "weight": parse_number(row.get("Weight")),
            }
        )

    total_value = sum(
        holding["positionValue"]
        for holding in holdings
        if isinstance(holding["positionValue"], float)
    )

    if total_value:
        for holding in holdings:
            if isinstance(holding["positionValue"], float):
                holding["weight"] = holding["positionValue"] / total_value
    
    print(holdings)
    return holdings


@app.get("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.post("/api/flex-statement")
def flex_statement():
    payload = request.get_json(silent=True) or {}
    token = str(payload.get("token", "")).strip()
    query_id = str(payload.get("queryId", "")).strip()

    if not token or not query_id:
        return jsonify(error="token and queryId are required"), 400

    try:
        send_text = fetch_text(SEND_REQUEST_URL, {"t": token, "q": query_id, "v": 3})
        reference_code = extract_reference_code(send_text)

        if not reference_code:
            return (
                jsonify(
                    error="SendRequest response does not contain ReferenceCode",
                    sendResponse=send_text,
                ),
                502,
            )

        statement_text = fetch_text(
            GET_STATEMENT_URL,
            {"t": token, "q": reference_code, "v": 3},
        )

        return jsonify(
            referenceCode=reference_code,
            holdings=parse_statement_text(statement_text),
            rawStatement=statement_text,
        )
    except HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        return jsonify(error=f"IBKR HTTP {error.code}", details=body), 502
    except (URLError, TimeoutError) as error:
        return jsonify(error=f"IBKR request failed: {error}"), 502
    except Exception as error:
        return jsonify(error=f"Server error: {error}"), 500


if __name__ == "__main__":
    app.run(host=HOST, port=PORT, debug=False)
