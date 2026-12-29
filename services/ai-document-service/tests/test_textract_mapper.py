import pytest

from app.extractors.textract_mapper import map_expense_pages
from app.schemas.expense import ExpenseField, ExpenseResult, ProviderMode
from app.schemas.field_keys import FieldKey
from tests.textract_shapes import BOX, detection, response, summary


def mapped(*pages: dict[str, object]) -> ExpenseResult:
    return map_expense_pages(list(pages), ProviderMode.LIVE)


def by_key(result: ExpenseResult) -> dict[FieldKey, ExpenseField]:
    return {f.fieldKey: f for f in result.fields if f.fieldKey}


def test_typed_fields_keep_raw_text_confidence_geometry_and_currency() -> None:
    result = mapped(response(summary("TOTAL", "$1,040.00", "Total", currency="USD")))

    total = by_key(result)[FieldKey.AMOUNT_TOTAL]
    assert (total.rawText, total.label, total.type) == ("$1,040.00", "Total", "TOTAL")
    assert total.confidence == 98.5
    assert total.currency == "USD"
    assert total.bbox is not None
    assert total.bbox.model_dump() == {k.lower(): v for k, v in BOX.items()}
    assert total.polygon is not None and total.polygon[0].x == 0.1


@pytest.mark.parametrize(
    ("field_type", "label", "value", "expected"),
    [
        ("OTHER", "GSTIN:", "29AAAAA0000A1ZY", FieldKey.VENDOR_GSTIN),
        ("OTHER", "Customer GSTIN", "27BBBBB1111B1ZN", FieldKey.CUSTOMER_GSTIN),
        ("OTHER", "VAT Reg No", "GB123456789", FieldKey.VENDOR_TAX_REG_NO),
        ("OTHER", "VAT 20%", "20.00", FieldKey.TAX_VAT),
        ("TAX", "IGST 18%", "1,620.00", FieldKey.TAX_IGST),
        ("OTHER", "CGST Rate", "9%", FieldKey.TAX_CGST_RATE),
        ("TAX", "Sales Tax 8.25%", "70.54", FieldKey.AMOUNT_TAX_TOTAL),
        ("OTHER", "Shipping", "$25.00", FieldKey.AMOUNT_SHIPPING),
        ("OTHER", "Discount", "10.00", FieldKey.AMOUNT_DISCOUNT),
        ("OTHER", "Currency:", "INR", FieldKey.INVOICE_CURRENCY),
        ("OTHER", "Shipping Address", "8 Depot Lane, OH 43000", None),
        ("OTHER", "Account No", "000123", None),
        ("VENDOR_NAME", "CGST", "Acme", FieldKey.VENDOR_NAME),
    ],
)
def test_label_rules(field_type: str, label: str, value: str, expected: FieldKey | None) -> None:
    result = mapped(response(summary(field_type, value, label)))

    assert result.fields[0].fieldKey == expected
    assert result.fields[0].rawText == value


def test_receiver_group_property_makes_a_gstin_the_customers() -> None:
    result = mapped(
        response(summary("OTHER", "27BBBBB1111B1ZN", "GSTIN", group="RECEIVER_BILL_TO"))
    )

    assert result.fields[0].fieldKey == FieldKey.CUSTOMER_GSTIN


def test_bare_name_in_a_vendor_group_is_the_vendor_name() -> None:
    result = mapped(response(summary("NAME", "Acme Traders", group="VENDOR")))

    assert result.fields[0].fieldKey == FieldKey.VENDOR_NAME
    assert result.fields[0].rawText == "Acme Traders"


@pytest.mark.parametrize("group", ["RECEIVER_BILL_TO", None])
def test_bare_name_outside_a_vendor_group_stays_unmapped(group: str | None) -> None:
    result = mapped(response(summary("NAME", "Jane Doe", group=group)))

    assert result.fields[0].fieldKey is None


def test_tax_rate_printed_in_the_label_becomes_its_own_field() -> None:
    result = mapped(response(summary("TAX", "450.00", "CGST 9%")))

    rate = by_key(result)[FieldKey.TAX_CGST_RATE]
    assert (rate.rawText, rate.ref, rate.confidence) == ("9%", "d1-s1-rate", 91.0)


def test_missing_values_are_absent_and_never_zero() -> None:
    blank = {"Type": {"Text": "DUE_DATE"}, "LabelDetection": detection("Due Date")}

    result = mapped(response(blank, summary("AMOUNT_PAID", "0.00")))

    assert [f.fieldKey for f in result.fields] == [FieldKey.AMOUNT_PAID]
    assert result.fields[0].rawText == "0.00"


def test_absent_geometry_and_confidence_are_null() -> None:
    field = summary("INVOICE_RECEIPT_ID", "A-1")
    field["ValueDetection"] = detection("A-1", None, geometry=False)

    number = mapped(response(field)).fields[0]

    assert (number.bbox, number.polygon, number.confidence) == (None, None, None)


def test_multipage_results_are_concatenated_with_line_items_and_warnings() -> None:
    row = {
        "LineItemExpenseFields": [
            {"Type": {"Text": "ITEM"}, "ValueDetection": detection("Hosting"), "PageNumber": 2},
            {"Type": {"Text": "PRICE"}, "ValueDetection": {"Text": ""}},
        ]
    }
    second = response(summary("TOTAL", "10.00", page=2), pages=2)
    second["ExpenseDocuments"][0]["LineItemGroups"] = [{"LineItems": [row, row]}]
    warning = [{"ErrorCode": "PARTIAL", "Pages": [2]}]

    result = mapped(
        response(summary("INVOICE_RECEIPT_ID", "A-1"), pages=2, Warnings=warning),
        second,
    )

    assert result.pageCount == 2
    assert [f.page for f in result.fields] == [1, 2]
    assert len({f.ref for f in result.fields}) == 2
    assert [line.lineNo for line in result.lineItems] == [1, 2]
    assert [c.type for c in result.lineItems[0].cells] == ["ITEM"]
    assert result.lineItems[0].cells[0].page == 2
    assert result.warnings == ["PARTIAL (pages 2)"]
    assert len(result.rawPages) == 2


@pytest.mark.parametrize(
    ("group", "expected"),
    [
        ("RECEIVER_SHIP_TO", FieldKey.CUSTOMER_SHIP_TO_ADDRESS),
        ("RECEIVER_BILL_TO", FieldKey.CUSTOMER_ADDRESS),
    ],
)
def test_the_ship_to_group_names_a_ship_to_address(group: str, expected: FieldKey) -> None:
    result = mapped(response(summary("RECEIVER_ADDRESS", "12 Dock Road", group=group)))

    assert result.fields[0].fieldKey == expected
