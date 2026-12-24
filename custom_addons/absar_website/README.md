# ABSAR Alomran website for Odoo 18

Two folders:

- `absar_website`: the design. Home, Projects, Services, Company and Contact, in English and Arabic.
- `absar_website_crm`: installs itself when the Odoo **Website + CRM** link (`website_crm`) is installed, and turns contact requests into CRM opportunities. Without it, requests are emailed to the company's email address.

## Deploy on Odoo.sh

1. Copy both folders into the top level of your GitHub repository.
2. Commit and push to a **staging** branch, not to production. Odoo.sh builds a copy of your database there.
3. Open the staging build, sign in, and turn on developer mode (Settings > Activate the developer mode).
4. Apps > **Update Apps List**. Search for "ABSAR" and install **ABSAR Alomran Website**.
5. Open the website and check it in English, in Arabic and on a phone. Send one test request from Contact.
6. When you are happy, merge the staging branch into production, take a backup, and repeat step 4 there.

## Before you go live

- **Arabic**: Website > Configuration > Settings > Languages must include Arabic. If you add Arabic after installing, the translations load with it.
- **Email**: requests go to the email address set on the company (Settings > Companies).
- **Old pages**: nothing is deleted. Unpublish the old pages you no longer want in Website > Site > Pages, and send their addresses to the new ones in Website > Configuration > Redirects, for example `/our-services` to `/services` and `/contactus` to `/contact`. Unpublish an old page before you redirect it.

## Go back

Website > Configuration > Settings > **ABSAR design**: switch it off and save. The previous homepage and header return and the new pages go offline. Uninstalling the app does the same and also deletes the new pages.

## Edit

- Texts and photos: open a page and press **Edit**. The animation stops while you edit and every text becomes visible.
- Arabic: open the Arabic page, press **Edit**, then **Translate**. If you change an English sentence, translate it again.
- The menu and the footer are not editable on the page. They are in `views/layout.xml`.
- A page you edited in Odoo keeps your version when the module is updated later.

The 3D files are in `static/film3d`. If the 3D does not show, check that this folder reached GitHub.

Three.js r170 (MIT licence) is included. Poppins and Cairo are used under the SIL Open Font License.
