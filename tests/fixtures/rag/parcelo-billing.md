# Parcelo billing architecture

Parcelo is a parcel delivery platform for small couriers. This note describes how billing works today.

## Invoicing
Parcelo bills customers monthly in arrears. A nightly job at 02:00 UTC collects the previous day's delivery usage, and invoices are generated on the first day of each month. Every invoice is issued in euros (EUR). Multi-currency invoicing is not supported: prices, invoices and payouts are all in EUR, and a customer outside the euro area pays in EUR as well.

## Corrections
An issued invoice can never be edited. If something is wrong, finance issues a credit note and a new invoice. This rule comes from the auditors: the invoice archive must stay immutable for seven years.

## Refunds
Refunds always need manual review by the finance team. There is no automatic refund path, even for failed deliveries, because refunds touch the payment provider's settlement files.
