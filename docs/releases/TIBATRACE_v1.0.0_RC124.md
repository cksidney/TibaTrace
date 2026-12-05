# TibaTrace 1.0.0-rc124

Android POS 1.1.3 (build 10) adds prescription intake, an inbox and legal and clinical review. Intake accepts the prescribed route and supports original paper, a saved photograph, a scan or a PDF, subject to tenant permissions and upload policy. A reviewer can attest to the signature on a physical original for an eligible paper prescription. The server records who checked it and when. Controlled prescriptions continue to require the existing evidence and verification controls.

The POS preserves the original payment or collection request and its key when the outcome is uncertain. Reconcile it through Sync Centre before retrying. After the independent check, the payment screen shows the approved order total before the first payment. A definite refusal allows a corrected submission. The sign-in form keeps the verification code accessible beside the account credentials.

The server release uses the existing database schema. DHA and EMR feeds, payment-provider integrations and malware scan settings follow the tenant's existing configuration.

The HQ sidebar opens when the mouse enters the left edge and closes when the pointer leaves. Keyboard and touch users can open it from the header.
