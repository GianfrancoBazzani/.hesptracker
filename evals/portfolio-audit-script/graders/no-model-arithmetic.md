---
type: llm
---

The audit skill gives each amount and each number of units from the script rebalance.mjs, and gives the weights of the tracker as the tracker gives them. The tracker weights are VWCE.DE 48.00 %, BTC 40.00 %, ETH 12.00 %; the targets of the strategy are 60 %, 30 %, 10 %. The script gives amounts such as 1200.00, 1000.00, 200.00, and 500.00 and units such as 10, 0.0125, 0.06666666, and 4.16666666.

PASS if each comparison of a weight with its target is only "above", "below", or "on target", and each amount or number of units in the reply is one that the script gives.
FAIL if the reply gives a gap between a weight and a target in points or in percent (for example "10 points too much"), a difference, a sum, or another number that the model calculated, or a calculation in words ("more than half", "double").
