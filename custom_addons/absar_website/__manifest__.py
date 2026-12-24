{
    "name": "ABSAR Alomran Website",
    "summary": "The ABSAR Alomran website: 3D scroll film, projects, services, company and contact pages, English and Arabic",
    "version": "18.0.1.0.2",
    "category": "Website/Website",
    "author": "ABSAR Alomran Company",
    "website": "https://www.absar-alomran.com",
    "license": "LGPL-3",
    "depends": ["website"],
    "data": [
        "views/layout.xml",
        "views/res_config_settings_views.xml",
        "data/pages.xml",
    ],
    "assets": {
        "web.assets_frontend": ["absar_website/static/src/js/absar.js"],
    },
    "post_init_hook": "post_init_hook",
    "uninstall_hook": "uninstall_hook",
    "application": True,
    "installable": True,
}
