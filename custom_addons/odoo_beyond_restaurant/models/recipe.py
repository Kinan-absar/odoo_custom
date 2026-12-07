from odoo import api, fields, models, _
from odoo.exceptions import ValidationError, UserError


class MrpBom(models.Model):
    _inherit = 'mrp.bom'

    restaurant_recipe = fields.Boolean(string='Restaurant Recipe', index=True, copy=True)
    restaurant_instructions = fields.Text(string='Kitchen Instructions')
    restaurant_currency_id = fields.Many2one('res.currency', compute='_compute_restaurant_cost')
    restaurant_batch_cost = fields.Monetary(compute='_compute_restaurant_cost', currency_field='restaurant_currency_id')
    restaurant_unit_cost = fields.Monetary(string='Cost / Sales Unit', compute='_compute_restaurant_cost', currency_field='restaurant_currency_id')
    restaurant_price = fields.Monetary(string='List Price / Unit', compute='_compute_restaurant_cost', currency_field='restaurant_currency_id')
    restaurant_margin = fields.Monetary(string='Ingredient Margin / Unit', compute='_compute_restaurant_cost', currency_field='restaurant_currency_id')
    restaurant_food_cost = fields.Float(string='Food Cost %', compute='_compute_restaurant_cost', digits=(16, 2))
    restaurant_margin_percent = fields.Float(string='Ingredient Margin %', compute='_compute_restaurant_cost', digits=(16, 2))

    @api.depends('company_id', 'product_qty', 'product_uom_id', 'product_id', 'product_tmpl_id',
                 'product_tmpl_id.list_price', 'product_id.lst_price',
                 'bom_line_ids.product_id', 'bom_line_ids.product_qty', 'bom_line_ids.product_uom_id',
                 'bom_line_ids.product_id.standard_price')
    @api.depends_context('company')
    def _compute_restaurant_cost(self):
        for bom in self:
            company = bom.company_id or self.env.company
            record = bom.with_company(company)
            product = record.product_id or record.product_tmpl_id.product_variant_id
            total = sum(record.bom_line_ids.mapped('restaurant_line_cost'))
            units = record.product_uom_id._compute_quantity(
                record.product_qty, product.uom_id, round=False
            ) if product and record.product_uom_id else 0.0
            cost = total / units if units > 0 else 0.0
            price = product.lst_price if product else 0.0
            bom.restaurant_currency_id = company.currency_id
            bom.restaurant_batch_cost = total
            bom.restaurant_unit_cost = cost
            bom.restaurant_price = price
            bom.restaurant_margin = price - cost
            bom.restaurant_food_cost = cost / price * 100 if price > 0 else 0.0
            bom.restaurant_margin_percent = (price - cost) / price * 100 if price > 0 else 0.0

    @api.constrains('restaurant_recipe', 'type', 'product_id', 'product_tmpl_id', 'company_id',
                    'product_qty', 'bom_line_ids', 'active')
    def _check_restaurant_recipe(self):
        for bom in self.filtered('restaurant_recipe'):
            if not bom.company_id:
                raise ValidationError(_('Restaurant recipes must belong to a company.'))
            bom.bom_line_ids._check_restaurant_ingredient()
            if bom.product_qty <= 0:
                raise ValidationError(_('Recipe output must be positive.'))
            if not bom.product_id and bom.product_tmpl_id.product_variant_count > 1:
                raise ValidationError(_('Select a specific product variant for this recipe.'))
            if bom.active:
                domain = [
                    ('id', '!=', bom.id), ('active', '=', True),
                    ('product_tmpl_id', '=', bom.product_tmpl_id.id),
                    ('company_id', 'in', [False, bom.company_id.id]),
                    ('type', '=', bom.type),
                    ('product_id', 'in', [False, (bom.product_id or bom.product_tmpl_id.product_variant_id).id]),
                ]
                if self.search_count(domain):
                    raise ValidationError(_('An overlapping active bill of materials exists for this product and type. Archive it before using this recipe.'))

    def action_restaurant_prepare(self):
        self.ensure_one()
        if self.type != 'normal':
            raise UserError(_('Only a batch preparation recipe can be manufactured.'))
        product = self.product_id or self.product_tmpl_id.product_variant_id
        return {
            'type': 'ir.actions.act_window',
            'name': _('Kitchen Preparation'),
            'res_model': 'mrp.production',
            'view_mode': 'form',
            'target': 'current',
            'context': {
                'default_company_id': self.company_id.id,
                'default_product_id': product.id,
                'default_bom_id': self.id,
                'default_product_qty': self.product_qty,
                'default_product_uom_id': self.product_uom_id.id,
            },
        }


class MrpBomLine(models.Model):
    _inherit = 'mrp.bom.line'

    restaurant_currency_id = fields.Many2one('res.currency', compute='_compute_restaurant_line_cost')
    restaurant_line_cost = fields.Monetary(string='Ingredient Cost', compute='_compute_restaurant_line_cost', currency_field='restaurant_currency_id')

    @api.depends('product_id', 'product_id.standard_price', 'product_qty', 'product_uom_id', 'bom_id.company_id')
    @api.depends_context('company')
    def _compute_restaurant_line_cost(self):
        for line in self:
            company = line.bom_id.company_id or self.env.company
            product = line.product_id.with_company(company)
            qty = line.product_uom_id._compute_quantity(line.product_qty, product.uom_id, round=False) if product and line.product_uom_id else 0.0
            line.restaurant_currency_id = company.currency_id
            line.restaurant_line_cost = qty * product.standard_price if product else 0.0

    @api.constrains('product_id', 'product_qty', 'product_uom_id', 'bom_id')
    def _check_restaurant_ingredient(self):
        for line in self.filtered(lambda l: l.bom_id.restaurant_recipe):
            if line.bom_product_template_attribute_value_ids:
                raise ValidationError(_('Use a separate recipe per variant instead of conditional ingredient lines.'))
            if line.product_qty <= 0:
                raise ValidationError(_('Ingredient quantity must be positive.'))
            if not line.product_id.is_storable:
                raise ValidationError(_('Restaurant ingredients must be inventory-tracked goods.'))
            if line.product_uom_id.category_id != line.product_id.uom_id.category_id:
                raise ValidationError(_('Ingredient unit must match its inventory unit category.'))
