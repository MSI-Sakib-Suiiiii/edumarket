-- QR code meetup handover: the buyer shows a one-time code, the seller scans it.
ALTER TABLE order_items
  ADD COLUMN handover_code   CHAR(8) NULL AFTER confirmed_at,
  ADD COLUMN handover_method ENUM('qr_scan','code','buyer_button') NULL AFTER handover_code;
