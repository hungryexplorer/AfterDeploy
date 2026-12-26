### AfterDeploy · FAIL

| Delivery | A → A | B → B | A → B verdict | Old-only responses |
| --- | --- | --- | --- | --- |
| HTML fallback | Pass | Pass | **FAIL** | 1 × 200 HTML |
| Hard 404 | Pass | Pass | **FAIL** | 1 × 404 |
| Keep old assets | Pass | Pass | **PASS** | 1 × 200 JS |

| Open-tab check | HTML fallback | Hard 404 | Keep old assets |
| --- | --- | --- | --- |
| `Preview opened on first click` | **Fail** | **Fail** | Pass |
| `Draft preserved` | **Fail** | **Fail** | Pass |

A → A and B → B are controls. A → B keeps the original tab open during the switch.
