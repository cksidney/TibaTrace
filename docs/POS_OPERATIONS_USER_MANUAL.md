# TibaTrace POS Operations User Manual

- **Document owner** Esenai Group Ltd
- **Edition** 1.2 · 4 December 2026
- **Release basis** Windows POS 1.1.3 and Android POS 1.1.2
- **Review schedule** After sign-in, checkout or register workflow changes

For TransElgon Apex cashiers, supervisors and pharmacy managers. Button names follow the Windows till. On Android, use the equivalent workspace when available on the installed build and assigned role.

## Sign in and restore access

1. Open TibaTrace POS on the enrolled till. Enter the **Username** exactly as listed in HQ, including capital letters, periods and other punctuation. Enter the current **Password** and select **Sign in**. Provide an authenticator or recovery code only if your account requires one.
2. For a new or reset account, open [TibaTrace HQ](https://tibatrace.esenai.co.ke/) in a browser and sign in using the temporary password. Complete **Secure your account**. Return to POS, sign out of any previous session, then use the password you just set.
3. If POS says **No active account found with the given credentials**, check the exact username and the current password in HQ. If HQ also rejects them, ask an authorized administrator to open **Administration & Users → Users** and verify the username, tenant and active status. Have the administrator use **Reset password** if needed and hand over the temporary password privately. Finish the change in HQ.
4. If HQ accepts the same credentials and the till still refuses sign-in on the release listed above, the cashier can change their password in HQ to a unique password with no spaces at the beginning or end. Then retry the POS once. If the issue persists, send support the exact message, time, register code and installed build.
5. **Workstation locked** appears when an operator has locked a signed-in till. The same operator can choose **Unlock workstation** with their own credentials. If changing operators, use the register handover procedure and have the incoming operator sign in separately.

Keep passwords, PINs, reset links, recovery codes and activation codes out of tickets, screenshots and group chats.

## Activate the till and open the register

### Manager setup

1. In HQ, open **Finance & Cash Control → Point of Sale Till Installers** and download the approved installer for the device. Keep the existing application data when updating an enrolled till. If the operating system cannot verify the publisher, ask the manager or support to verify the downloaded installer.
2. In **Finance & Cash Control → Register Physical Till**, create a physical register for the intended active branch. On the device, sign in with an authorized account and choose **Activation → Submit Activation Request**. Select the correct branch and available register. Enter the device name and business justification.
3. A separate authorized reviewer approves the request in **Administration & Users → POS Activations**. On that same device, choose **Refresh approval status**, enter the one-time code privately, then choose **Complete device enrolment**. For a previously enrolled till that needs activation again, ask for recovery of the existing activation.

### Open and hand over

1. After sign-in, confirm the displayed branch and register. The branch business day must be open, and any prior session must have its final Z report.
2. Choose **Register → Open register**. Count the actual opening float by denomination and select **Confirm count and open**. Verify the open register and your operator shift before starting checkout.
3. For a change of cashier on the same register, the outgoing operator chooses **Request handover**. After the incoming operator signs in, they choose **Accept handover** and check that the register shows their shift.

## Sell and take payment

1. Open **Retail**, choose the **Retail store**, then select **Start new sale**. Scan the barcode or search by item name, SKU or barcode. Check the product, selling unit, quantity, price and basket total. Route prescriptions to the clinical workspace for the assigned pharmacist.
2. Open the sale payment action. For cash, enter the amount received and verify the change. Where an external card terminal is approved, check its result and record the actual approval reference. Use M-PESA or an integrated terminal only when the manager confirms that the approved provider is active and the tender is available on screen.
3. For supported split payments, confirm each tender and review the remaining balance. Confirm that payment is settled and the sale is complete before handing over goods. The receipt is available through **Print Centre** after completion.
4. If a payment times out, open the original sale and choose **Check original payment**. Reconcile the provider or terminal result before taking any further payment. When the original attempt is confirmed absent, use **Retry original command** if offered. If payment was recorded and the sale still needs completion, follow the warning and use **Finish paid sale** when available.
5. If **Retail store** is empty, ask the manager to check the till's branch and active stock location. If one item is missing, ask them to check the active SKU, published price, and released stock for that branch.

## Follow a prescription through dispensing

1. Open **Clinical** and select the prescription. Confirm the patient using the safety banner, then review the current stage and any blocker.
2. On Windows, open **All steps** on a narrow display to review the complete workflow. Use **Prescription**, **Payment**, **Handover** and **Timeline** to see the detail and authorised actions for the selected episode.
3. On Android, choose **Show all dispensing steps** for the complete checklist. Use the payment or collection action shown when the episode is ready.
4. Resolve any blocker through the assigned pharmacist or supervisor. Record collection after the required handover steps.

## Handle returns, print and sync

1. For a completed sale choose **Retail → Returns & refunds**. Enter the original receipt number, returned quantities and the reason, then submit the request. A different authorized supervisor reviews the refund. Keep physical returns in the approved quarantine location.
2. If a checkout is unfinished but money was collected, use **Return an unfinished payment → Request payment void**. The supervisor checks each tender and confirms the return through its original payment method.
3. In **Print Centre** on Windows, choose the installed Windows printer and select **Refresh queue**. Open the existing job and choose **Print via Windows driver**. If asked, use **Confirm physical output** after checking the paper receipt or label.
4. If printing fails, inspect paper, printer and the queue. Use **Retry existing job** when offered or **Request reprint** for a controlled copy. An internal receipt records the sale. A fiscal receipt requires an accepted VSCU response when the tenant has that service configured.
5. In **Sync Centre**, check for pending or unreconciled actions. Reconnect and return to the original transaction to resolve it. Ask the supervisor to review unsettled payments or unresolved sync before closing.

## Close the shift and reconcile

1. Finish or recover outstanding checkouts, returns and handovers. Record permitted cash movements under **Register → Record cash movement**. Enter the amount, reference and reason, and obtain a separate approval when required.
2. An authorized operator can choose **Generate X report** for a reading during the shift. For final closure, the operator with the Z report permission opens **Register → Close with Z report**, counts the drawer by denomination and selects **Confirm count and close**. Review the recorded variance and retain the Z report.
3. In HQ **Finance & Cash Control**, the manager reviews **Open Register Sessions**, sessions missing an authoritative Z report, drawer variances and forced closures. Resolve exceptions and record the reason before the authorized operator closes the branch business day.
4. At the end of work choose **Sign out**. Use **Lock** when temporarily stepping away. Confirm your own shift after an operator handover.

For support, include the branch, register, installed build, exact error and time. For a payment or printing issue include the original transaction or receipt reference. Keep patient identifiers and authentication details out of the report.

For prescription intake and pharmacist review, see the [clinical workflow guide](POS_CLINICAL_WORKFLOW_GUIDE.md) and [prescription intake guide](POS_RX_INTAKE_GUIDE.md).
