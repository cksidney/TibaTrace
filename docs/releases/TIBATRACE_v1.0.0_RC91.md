# TibaTrace server 1.0.0-rc91

- The worker revisits pending item setup for active tenants every 15 minutes. A reviewed national medicine code or a uniquely resolved PPB registration number can add the national reference and its tenant selection.
- HQ shows suggestions based on the medicine name, dosage form and strength in Complete details. The reviewer checks the actual pack and saves the selected reference.
- Background matching records its source evidence and leaves stock posting, price approval, SKU activation and stock release to the existing workflows.
- The release has no database migrations. Rollback restores the prior server images. Cached suggestions expire and reconciled review evidence stays in the audit history.
