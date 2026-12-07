{
    'name': 'Odoo Beyond - Restaurant & Food Cost',
    'version': '18.0.2.0.0',
    'category': 'Sales/Point of Sale',
    'summary': 'Restaurant recipes, ingredient costing, stock control and kitchen preparation',
    'author': 'Odoo Beyond',
    'license': 'LGPL-3',
    'depends': ['mrp', 'point_of_sale', 'pos_mrp', 'purchase_stock', 'stock', 'web'],
    'data': [
        'security/restaurant_security.xml',
        'security/ir.model.access.csv',
        'views/restaurant_views.xml',
    ],
    'assets': {
        'web.assets_backend': [
            'odoo_beyond_restaurant/static/src/js/dashboard.js',
            'odoo_beyond_restaurant/static/src/xml/dashboard.xml',
        ],
    },
    'application': True,
    'installable': True,
}
