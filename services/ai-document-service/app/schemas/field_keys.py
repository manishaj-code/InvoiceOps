"""fieldKey catalogue (contracts §8). Mirrors the backend; change both together."""

from enum import StrEnum


class FieldKey(StrEnum):
    INVOICE_NUMBER = "invoice.number"
    INVOICE_DATE = "invoice.date"
    INVOICE_DUE_DATE = "invoice.dueDate"
    INVOICE_CURRENCY = "invoice.currency"
    INVOICE_PO_NUMBER = "invoice.poNumber"
    INVOICE_PAYMENT_TERMS = "invoice.paymentTerms"
    INVOICE_TYPE = "invoice.type"

    VENDOR_NAME = "vendor.name"
    VENDOR_ADDRESS = "vendor.address"
    VENDOR_EMAIL = "vendor.email"
    VENDOR_PHONE = "vendor.phone"
    VENDOR_GSTIN = "vendor.gstin"
    VENDOR_TAX_REG_NO = "vendor.taxRegNo"

    CUSTOMER_NAME = "customer.name"
    CUSTOMER_ADDRESS = "customer.address"
    CUSTOMER_SHIP_TO_ADDRESS = "customer.shipToAddress"
    CUSTOMER_GSTIN = "customer.gstin"
    CUSTOMER_TAX_ID = "customer.taxId"
    CUSTOMER_CONTACT = "customer.contact"

    AMOUNT_SUBTOTAL = "amount.subtotal"
    AMOUNT_DISCOUNT = "amount.discount"
    AMOUNT_TAXABLE = "amount.taxable"
    AMOUNT_SHIPPING = "amount.shipping"
    AMOUNT_TAX_TOTAL = "amount.taxTotal"
    AMOUNT_TOTAL = "amount.total"
    AMOUNT_PAID = "amount.paid"
    AMOUNT_BALANCE_DUE = "amount.balanceDue"

    TAX_CGST = "tax.cgst"
    TAX_SGST = "tax.sgst"
    TAX_IGST = "tax.igst"
    TAX_VAT = "tax.vat"
    TAX_OTHER = "tax.other"
    TAX_CGST_RATE = "tax.cgst.rate"
    TAX_SGST_RATE = "tax.sgst.rate"
    TAX_IGST_RATE = "tax.igst.rate"
    TAX_VAT_RATE = "tax.vat.rate"
    TAX_OTHER_RATE = "tax.other.rate"
