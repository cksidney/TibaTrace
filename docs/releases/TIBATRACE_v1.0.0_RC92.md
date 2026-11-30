# TibaTrace server 1.0.0-rc92

- HQ shows whole physical counts and stocktake variances without decimal padding. Fractional quantities retain their exact value.
- Opening-stock CSV downloads use compact numbers for saved counts and batch quantities.
- This release has no database migrations. Existing stock precision and audited observations remain available for measured quantities and reconciliation.
