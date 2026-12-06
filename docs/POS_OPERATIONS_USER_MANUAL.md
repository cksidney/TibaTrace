# TibaTrace POS User Guide

- **Document owner** Esenai Group Ltd
- **Edition** 1.3 · 6 December 2026
- **Release basis** Windows POS 1.1.4 (build 21) and Android POS 1.1.5 (build 12)
- **Review schedule** After changes to sign-in, checkout, dispensing or register operations

For cashiers, pharmacy professionals, supervisors and tenant managers. Follow the steps for your device and use the account assigned to your role. The cashier owns the cash shift. The pharmacist verifies the prescription and records the clinical actions within their authority. A different authorized operator performs the independent final check.

## Install and activate the till

1. Sign in to [TibaTrace HQ](https://tibatrace.esenai.co.ke/). In **Finance & Cash Control**, open **POS installers** and download the approved Windows or Android package. The [POS installation page](https://tibatrace.esenai.co.ke/pos/) also links to HQ.
2. **Windows.** Extract the whole managed ZIP. Follow the enclosed **INSTALLATION-GUIDE.md** and run **Install-TibaTrace.ps1** as directed. If Windows cannot verify the publisher, have the authorized administrator check the downloaded package and complete the managed publisher enrolment.
3. **Android.** Install the signed APK on your approved ARM64 device. Apply updates over the existing app so the device can retain its activation and saved operations. Have your administrator use the site’s approved app installation process.
4. In HQ **Finance & Cash Control → Physical tills**, register the till against the intended active branch. Sign in on the device and open the activation screen. On Windows, use **Activation → Submit Activation Request**. On Android, use **Activate this POS installation**. Select the branch and register, then enter the device name and business justification.
5. A different authorized reviewer opens **Administration & Users → POS Activations** in HQ and approves the request. On the device, choose **Refresh approval status**, enter the one-time challenge and complete enrolment. Request recovery of the existing activation if a previously enrolled device loses access.

## Sign in and open the register

1. On the enrolled device, enter the exact **Email or username** shown in HQ and your current **Password**. Choose **Sign in securely** on Windows or **Sign in** on Android. Use the verification-code control when your account requires it.
2. If an administrator gives you a temporary password, sign in to HQ first and complete **Secure your account**. Use the new password at the POS. If sign-in still fails, have the administrator check the username, tenant, assignment and active status in **Administration & Users → Users**.
3. Check the displayed branch, till and business date. The branch business day must be open. Resolve any earlier till session that still needs a final Z report.
4. Open **Register → Open register**. Count the actual opening float by denomination, submit the count, and confirm the register and your operator shift are open before taking payment.
5. For an operator change, the outgoing cashier chooses **Request handover**. The incoming cashier signs in with their own account, selects **Accept handover**, and confirms the shift shows their name. Use **Lock** when stepping away temporarily and **Sign out** when handing over or leaving.

Keep passwords, temporary passwords, PINs, recovery codes and activation challenges out of tickets, screenshots and group chats.

## Sell retail items

1. Open **Retail** and choose the active store assigned to the till. Start a sale, scan the barcode or search by item name, SKU or barcode. Verify the item, selling unit, quantity, price and basket total. Route prescriptions through **Clinical**.
2. **Windows.** Use the tender methods enabled for your store. For cash, enter the amount received and confirm the change. If using an approved external terminal, check its result and record the actual approval reference. Check the remaining balance after each supported split tender.
3. **Android.** Retail checkout is cash only on this release. Enter cash received, complete the sale and check the change shown on the receipt.
4. Check that payment has settled and the sale is complete before handing over goods. If Windows shows **Finish paid sale**, use it to complete the original sale without taking money again.
5. If no store appears, have the manager check the branch assignment and active stock location. For a missing item, check its active selling SKU, published price and released stock for that branch.

## Receive a prescription

1. Open **Clinical**. On Windows, select **Receive prescription**. On Android, open **Prescription intake**, then **Receive prescription**.
2. Confirm the patient and prescriber before selecting their existing records. Create or correct patient and prescriber records in HQ if needed. Enter the original prescription reference, date and type.
3. For each line, choose the exact medicine and selling pack. Copy the authorised quantity, route and directions from the original. Check the strength, form and unit against the prescription.
4. Confirm the genuine paper original is available for review, or attach an approved JPEG, PNG or PDF when uploads are available to your role. The upload limit is five files, up to 5 MB each and 8 MB total. Use the displayed scanning status when assessing an attachment. DHA and EMR feeds need tenant activation before they can be used.
5. Choose **Receive for review**. If the connection drops before you get a result, use **Check original intake** on Windows or **Check original submission** on Android. Resubmit the saved original only when the system offers that retry.

## Verify, prepare and check the medicines

1. The pharmacist opens the received prescription, checks the original and confirms the prescriber’s signature where the review screen asks for it. Choose **Run legal validation**.
2. Start clinical review, record the outcome and rationale, and resolve blocking findings through the authorized pharmacist workflow. Complete pharmacist verification.
3. Select the dispensing store and an approved priced order for the same branch. Verify that the order’s products, quantities and units match the prescription. Choose **Open dispensing episode**.
4. In the episode, reserve the prescribed quantity, allocate the eligible batches and record preparation. Verify the batch and expiry against the physical pack, and follow the additional checks for controlled medicines.
5. A different authorized checker confirms the final checklist and selects **Record independent final check**. Review the current stage and any blocker before moving to payment. Windows has **All steps** on narrow displays. Android has **Show all dispensing steps**.

## Take payment and recover a retry

1. Open the episode when it is ready for payment. Check the amount due and the settled and remaining totals. On Windows use the episode’s **Payment** workspace. On Android choose **Review payment**, select the tender, and choose **Take payment**.
2. If Android refuses a cash amount below the balance due, confirm **Settled** has not changed. Correct the amount and choose **Take payment** again. Check that the balance reaches zero before handover.
3. If the network drops or the outcome is unknown, stop and reopen the original transaction. Check the episode and payment status. For an external terminal or provider, check its original result before collecting more money.
4. On Windows retail, use **Check original payment** and then **Retry original command** only if the original is confirmed absent. For a clinical payment or collection, use **Resume original payment** or **Resume original collection**, then **Retry saved action** when offered. The same operator must resume their saved action.

Use a card terminal only where approved and enter card details only on the terminal. Android clinical manual card collection requires the actual approval reference. Use Daraja, integrated terminals and other tender options only where the tenant has enabled them and the till offers them.

## Counsel and confirm collection

1. After payment, open **Counselling** on Android or the **Handover** workspace on Windows. Complete the checklist with the patient or authorized collector, then choose **Record counselling**.
2. Check the collector’s identity as required. Enter the collector name and any required identification, relationship or collection evidence. Choose **Confirm collection** once.
3. If collection is refused because counselling is missing, the episode remains paid and open. Record counselling, return to **Collection**, check the collector details, and retry **Confirm collection**.
4. Check for the **Collected by** confirmation and timestamp. Use the original episode or timeline to resolve any uncertainty about handover. Collection posts the inventory movement, so use the supervised correction workflow if it was recorded in error.

## Handle receipts, returns and sync

1. In Windows **Print Centre**, select the installed printer, refresh the queue and open the existing job. Use **Print via Windows driver**. If asked to **Confirm physical output**, check the paper first. Android **Print** shows queue and recovery actions available for the assigned device and role.
2. If a document fails, use the existing job’s retry action. For a controlled copy of a completed output, use **Request reprint**. An internal receipt records the transaction. The fiscal document is available when the tenant’s configured VSCU accepts the submission.
3. For a completed Windows retail sale, open **Returns and refunds**. Enter the original receipt, quantities and reason. A different authorized supervisor approves the refund. Place returned goods in the designated quarantine location.
4. For an unfinished sale that already collected money, use **Request payment void** where offered. The supervisor verifies every original tender and returns it through its original payment method before finishing the void.
5. Review **Sync Centre** on Windows or **Sync** on Android for pending actions. Reconnect and resolve the original transaction. Escalate unsettled receipts, returns or payment outcomes before closing the till.

## Close the register and reconcile

1. Finish or recover open sales, returns and handovers. Record permitted deposits, safe drops or other movements through **Register** and obtain separate approval where required.
2. An authorized operator can generate an **X report** for an interim reading. At final closure, choose **Close with Z report** on Windows or **Close register** on Android. Count the actual cash by denomination, submit the count and confirm the recorded variance and final Z report.
3. In HQ **Finance & Cash Control**, the manager reviews **Open register sessions**, cash declarations, variances and forced closures. Investigate unresolved items and record the reason before closing the branch business day.
4. Sign out after closing. For support, provide the branch, register, build, exact error and time. For settlement or printing, include the original transaction or receipt reference. Leave out patient identifiers and authentication details.
