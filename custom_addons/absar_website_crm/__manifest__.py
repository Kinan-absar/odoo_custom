{
    "name": "ABSAR Alomran Website: CRM",
    "summary": "Sends requests from the ABSAR contact page to CRM",
    "version": "18.0.1.0.2",
    "category": "Website/Website",
    "author": "ABSAR Alomran Company",
    "license": "LGPL-3",
    "depends": ["absar_website", "website_crm"],
    "data": ["data/contact.xml"],
    "auto_install": True,
    "uninstall_hook": "uninstall_hook",
}
