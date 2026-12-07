{
    'name': 'Odoo Beyond - Restaurant & Food Cost',
    'version': '18.0.1.0.0',
    'category': 'Sales/Point of Sale',
    'summary': 'Restaurant recipes, ingredient costing, stock control and kitchen preparation',
    'author': 'Odoo Beyond',
    'license': 'LGPL-3',
    'depends': ['mrp', 'point_of_sale', 'purchase_stock', 'stock'],
    'data': [
        'security/restaurant_security.xml',
        'security/ir.model.access.csv',
        'views/restaurant_views.xml',
    ],
    'application': True,
    'installable': True,
}
