from odoo.exceptions import UserError, ValidationError
from odoo.tests.common import TransactionCase, tagged


@tagged('post_install', '-at_install')
class TestRestaurant(TransactionCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.kg = cls.env.ref('uom.product_uom_kgm')
        cls.gram = cls.env.ref('uom.product_uom_gram')
        cls.unit = cls.env.ref('uom.product_uom_unit')
        cls.ingredient = cls.env['product.product'].create({
            'name': 'Test Chicken', 'type': 'consu', 'is_storable': True,
            'uom_id': cls.kg.id, 'uom_po_id': cls.kg.id, 'standard_price': 20,
        })
        cls.meal = cls.env['product.product'].create({
            'name': 'Test Sandwich', 'type': 'consu', 'is_storable': True,
            'uom_id': cls.unit.id, 'uom_po_id': cls.unit.id, 'list_price': 15,
            'available_in_pos': True,
        })
        cls.bom = cls.env['mrp.bom'].create({
            'restaurant_recipe': True, 'type': 'phantom',
            'product_tmpl_id': cls.meal.product_tmpl_id.id,
            'product_qty': 1, 'product_uom_id': cls.unit.id,
            'company_id': cls.env.company.id,
            'bom_line_ids': [(0, 0, {
                'product_id': cls.ingredient.id, 'product_qty': 150,
                'product_uom_id': cls.gram.id,
            })],
        })

    def test_recipe_cost_conversion(self):
        self.assertAlmostEqual(self.bom.restaurant_unit_cost, 3)
        self.assertAlmostEqual(self.bom.restaurant_food_cost, 20)
        self.assertAlmostEqual(self.bom.restaurant_margin, 12)

    def test_duplicate_recipe(self):
        with self.assertRaises(ValidationError), self.cr.savepoint():
            self.bom.copy()

    def test_count_snapshot(self):
        location = self.env['stock.warehouse'].search([
            ('company_id', '=', self.env.company.id)], limit=1).lot_stock_id
        self.env['stock.quant']._update_available_quantity(self.ingredient, location, 10)
        count = self.env['obr.restaurant.count'].create({
            'product_id': self.ingredient.id, 'location_id': location.id, 'actual_qty': 9,
        })
        count.action_record()
        self.assertAlmostEqual(count.expected_qty, 10)
        self.assertAlmostEqual(count.variance_qty, -1)
        self.assertAlmostEqual(count.variance_value, -20)
        with self.assertRaises(UserError):
            count.write({'actual_qty': 8})
        self.assertAlmostEqual(self.ingredient.with_context(location=location.id).qty_available, 10)
