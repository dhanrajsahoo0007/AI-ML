# Refunds for order problems: support policy v3

Owner: Support Operations. In force from 1 November 2026. It replaces v2 (March). Agents and the automatic
resolver in order-support follow the same rules.

## How to use it

- Check the rules in order, top to bottom. The first rule that applies decides the ticket. Do not combine
  rules: an order that was late and also had a missing item is decided by the missing-item rule alone.
- Write the rule id on the ticket, so a lead can see why it was decided that way.
- Lateness is measured from the promised time: the end of the delivery window the customer saw at checkout.
  Never from the live ETA, which moves while the courier drives. Count whole minutes, rounded down.

## Rules

| Id | When | Do |
| --- | --- | --- |
| SP-1 | The customer's account is on a Trust and Safety hold | Escalate. Never refund automatically. |
| SP-2 | The customer has had 3 or more refunds in the last 30 days | Escalate |
| SP-3 | The courier has not marked the order delivered | Escalate: an agent checks with the courier |
| SP-4 | The customer says it never arrived, and the courier took a drop-off photo | Escalate: an agent checks the photo |
| SP-5 | The customer says it never arrived | Refund in full |
| SP-6 | Items are missing or wrong | Refund missing items at 100% and wrong items at 50% of their price |
| SP-7 | Delivered 45 minutes or more after the promised time | Refund 50% of the food |
| SP-8 | Delivered 20 to 44 minutes after the promised time | Refund 25% of the food |
| SP-9 | None of the above | Close with no refund |

## Amounts

- "The food" means the item lines: each item's price times its quantity. Not the delivery fee, the service fee
  or the tip.
- An item's price is its price on the order. A promo code does not lower item refunds.
- "Refund in full" means everything the customer paid that has not been refunded yet, tip included.
- Wrong items stay with the customer, which is why they get 50%.
- Work out the exact amount first, then round once, to the cent, half up. Finance reconciles to the cent.
- Never refund more than the customer paid for the order, counting every earlier refund, including ones an agent
  made from the payments console. If a rule's amount is more than what is left, refund what is left. If nothing
  is left, close the ticket as fully refunded.
