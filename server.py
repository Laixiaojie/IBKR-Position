from pathlib import Path
from re import search
import json
import requests
from datetime import date
from flask import Flask, jsonify, request, send_from_directory


HOST = "127.0.0.1"
PORT = 8000
BASE_DIR = Path(__file__).resolve().parent
SEND_REQUEST_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/SendRequest"
GET_STATEMENT_URL = "https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService/GetStatement"
# 获取汇率
FRANKFURTER_API_URL = "https://api.frankfurter.dev/v1"

DIST_DIR = BASE_DIR / "dist"
app = Flask(__name__, static_folder=str(DIST_DIR), static_url_path="")


def fetch_text(url, params):
    response = requests.get(
        url,
        params=params,
        headers={
            "Accept": "application/xml,text/xml,text/plain,*/*",
            "User-Agent": "totalview-flex-proxy/1.0",
        },
        timeout=30,
    )
    response.raise_for_status()
    return response.text


def fetch_json(url, params):
    response = requests.get(
        url,
        params=params,
        headers={
            "Accept": "application/json",
            "User-Agent": "totalview-flex-proxy/1.0",
        },
        timeout=30,
    )
    response.raise_for_status()
    return response.text


def extract_reference_code(xml_text):
    match = search(r"<ReferenceCode>\s*(\d+)\s*</ReferenceCode>", xml_text, flags=2)
    return match.group(1) if match else ""


def parse_number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return value


def parse_rows(lines):
    if not lines:
        return []

    headers = [header.strip() for header in lines[0].split("|")]
    rows = []

    for line in lines[1:]:
        values = [value.strip() for value in line.split("|")]
        rows.append(dict(zip(headers, values)))

    return rows


def parse_statement_sections(statement_text):
    lines = [line.strip() for line in statement_text.splitlines() if line.strip()]
    if not lines:
        return {
            "cashBalances": [],
            "holdings": [],
            "trades": [],
        }

    sections = {
        "cashBalances": [],
        "holdings": [],
        "trades": [],
    }
    section_headers = {
        "cashBalances": {"CurrencyPrimary", "NetCashBalanceSLB"},
        "holdings": {"Symbol", "Quantity", "PositionValue"},
        "trades": {"Buy/Sell", "Symbol", "TradePrice"},
    }
    current_section = ""
    headers = []

    for line in lines:
        values = [value.strip() for value in line.split("|")]
        fields = set(values)
        section = next(
            (name for name, required in section_headers.items() if required <= fields),
            None,
        )

        if section:
            current_section = section
            headers = values
        elif current_section:
            sections[current_section].append(dict(zip(headers, values)))

    return {
        "cashBalances": parse_cash_balances(sections["cashBalances"]),
        "holdings": parse_holdings(sections["holdings"]),
        "trades": parse_trades(sections["trades"]),
    }


def parse_cash_balances(rows):
    cash_balances = []

    for row in rows:
        cash_balances.append(
            {
                "currencyPrimary": row.get("CurrencyPrimary", ""),
                "netCashBalanceSLB": parse_number(row.get("NetCashBalanceSLB")),
                "netCashBalanceSLBSecurities": parse_number(
                    row.get("NetCashBalanceSLBSecurities")
                ),
                "netCashBalanceSLBCommodities": parse_number(
                    row.get("NetCashBalanceSLBCommodities")
                ),
            }
        )

    return cash_balances


def parse_holdings(rows):
    holdings = []

    for row in rows:
        holdings.append(
            {
                "symbol": row.get("Symbol", ""),
                "quantity": parse_number(row.get("Quantity")),
                "markPrice": parse_number(row.get("MarkPrice")),
                "positionValue": parse_number(row.get("PositionValue")),
                "costBasisPrice": parse_number(row.get("CostBasisPrice")),
                "costBasisMoney": parse_number(row.get("CostBasisMoney")),
                "fifoPnlUnrealized": parse_number(row.get("FifoPnlUnrealized")),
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
    
    return holdings


def parse_trades(rows):
    trades = []

    for row in rows:
        trades.append(
            {
                "side": row.get("Buy/Sell", ""),
                "symbol": row.get("Symbol", ""),
                "dateTime": row.get("DateTime", ""),
                "tradeDate": row.get("TradeDate", ""),
                "tradePrice": parse_number(row.get("TradePrice")),
                "quantity": parse_number(row.get("Quantity")),
                "ibCommission": parse_number(row.get("IBCommission")),
                "proceeds": parse_number(row.get("Proceeds")),
                "weight": parse_number(row.get("Weight")),
            }
        )

    return trades


def parse_statement_text(statement_text):
    return parse_statement_sections(statement_text)["holdings"]


def last_month_same_day(today):
    year = today.year
    month = today.month - 1

    if month == 0:
        year -= 1
        month = 12

    next_month_year = year + 1 if month == 12 else year
    next_month = 1 if month == 12 else month + 1
    last_day = (date(next_month_year, next_month, 1) - date.resolution).day

    return date(year, month, min(today.day, last_day))


def flex_date_range(selected_date="", selected_start=""):
    latest = date.today() - date.resolution
    while latest.weekday() >= 5:
        latest -= date.resolution
    to_date = latest
    if selected_date:
        if not isinstance(selected_date, str) or not search(r"^\d{4}-\d{2}-\d{2}$", selected_date):
            raise ValueError("Invalid report end date")
        to_date = date.fromisoformat(selected_date)
        if to_date.year < 1000 or to_date > latest:
            raise ValueError("Report end date must be no later than yesterday")
        if to_date.weekday() >= 5:
            raise ValueError("Report end date must be Monday through Friday")
    from_date = last_month_same_day(to_date)
    if selected_start:
        if not isinstance(selected_start, str) or not search(r"^\d{4}-\d{2}-\d{2}$", selected_start):
            raise ValueError("Invalid report start date")
        from_date = date.fromisoformat(selected_start)
        if from_date.year < 1000 or from_date > to_date:
            raise ValueError("Start date must be on or before end date")
    if (to_date - from_date).days + 1 > 365:
        raise ValueError("Report range must not exceed 365 days")
    return from_date.strftime("%Y%m%d"), to_date.strftime("%Y%m%d")


@app.get("/")
def index():
    return send_from_directory(DIST_DIR, "index.html")


@app.post("/api/flex-statement")
def flex_statement():
    payload = request.get_json(silent=True) or {}
    token = str(payload.get("token", "")).strip()
    query_id = str(payload.get("queryId", "")).strip()

    if not token or not query_id:
        return jsonify(error="token and queryId are required"), 400

    try:
        fd, td = flex_date_range(payload.get("toDate", ""), payload.get("fromDate", ""))
    except (ValueError, TypeError):
        return jsonify(error="Invalid date range: use YYYY-MM-DD, start <= end <= yesterday, end must be Monday-Friday, up to 365 days"), 400

    try:
        print(fd)
        print(td)
        send_text = fetch_text(
            SEND_REQUEST_URL,
            {"t": token, "q": query_id, "fd": fd, "td": td, "v": 3},
        )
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
            {"t": token, "q": reference_code, "fd": fd, "td": td, "v": 3},
        )

        statement_data = parse_statement_sections(statement_text)

        print(statement_text)
        print('\n\n\n')
        print(statement_data)

        return jsonify(
            referenceCode=reference_code,
            # 开始日期
            fromDate=fd,
            # 结束日期
            toDate=td,
            # 现金余额
            cashBalances=statement_data["cashBalances"],
            # 未平仓持仓
            holdings=statement_data["holdings"],
            # 交易流水
            trades=statement_data["trades"],
            # 原始数据
            rawStatement=statement_text,
        )

    except requests.HTTPError as error:
        return jsonify(error=f"IBKR HTTP {error.response.status_code}", details=error.response.text), 502
    except (requests.RequestException, TimeoutError) as error:
        return jsonify(error=f"IBKR request failed: {error}"), 502
    except Exception as error:
        return jsonify(error=f"Server error: {error}"), 500


@app.get("/api/exchange-rate")
def exchange_rate():
    base = str(request.args.get("base", "USD")).strip().upper()
    symbols = str(request.args.get("symbols", "")).strip().upper()
    rate_date = str(request.args.get("date", "")).strip()
    amount = request.args.get("amount", type=float)

    if not base:
        return jsonify(error="base is required"), 400

    params = {"base": base}
    if symbols:
        params["symbols"] = symbols

    try:
        endpoint = f"{FRANKFURTER_API_URL}/latest"
        if rate_date:
            endpoint = f"{FRANKFURTER_API_URL}/{rate_date}"

        raw_text = fetch_json(endpoint, params)
        rate_data = json.loads(raw_text)
        rates = rate_data.get("rates", {})

        response_data = {
            "base": rate_data.get("base", base),
            "date": rate_data.get("date", rate_date or ""),
            "rates": rates,
        }

        if amount is not None:
            response_data["amount"] = amount
            response_data["converted"] = {
                currency: round(amount * float(rate), 6)
                for currency, rate in rates.items()
            }

        return jsonify(response_data)
    except requests.HTTPError as error:
        return jsonify(error=f"Frankfurter HTTP {error.response.status_code}", details=error.response.text), 502
    except requests.RequestException as error:
        return jsonify(error=f"Frankfurter request failed: {error}"), 502
    except Exception as error:
        return jsonify(error=f"Server error: {error}"), 500


if __name__ == "__main__":
    app.run(host=HOST, port=PORT, debug=False)
