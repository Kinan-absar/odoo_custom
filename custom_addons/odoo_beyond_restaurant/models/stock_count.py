from odoo import api, fields, models, _
from odoo.exceptions import UserError, ValidationError


class RestaurantCount(models.Model):
    _name = 'obr.restaurant.count'
    _description = 'Restaurant Inventory Variance Snapshot'
    _order = 'count_date desc, id desc'
    _check_company_auto = True

    company_id = fields.Many2one('res.company', required=True, default=lambda self: self.env.company)
    currency_id = fields.Many2one(related='company_id.currency_id')
    product_id = fields.Many2one('product.product', required=True, check_company=True, domain="[('is_storable','=',True)]")
    location_id = fields.Many2one('stock.location', required=True, check_company=True, domain="[('usage','=','internal')]")
    uom_id = fields.Many2one(related='product_id.uom_id')
    count_date = fields.Datetime(readonly=True)
    expected_qty = fields.Float(readonly=True, digits='Product Unit of Measure')
    actual_qty = fields.Float(string='Counted Quantity', required=True, digits='Product Unit of Measure')
    unit_cost = fields.Monetary(readonly=True, currency_field='currency_id')
    variance_qty = fields.Float(compute='_compute_variance', store=True, digits='Product Unit of Measure')
    variance_value = fields.Monetary(compute='_compute_variance', store=True, currency_field='currency_id')
    notes = fields.Text()
    state = fields.Selection([('draft','Draft'), ('done','Recorded')], default='draft', required=True, readonly=True)

    @api.depends('expected_qty', 'actual_qty', 'unit_cost', 'state')
    def _compute_variance(self):
        for rec in self:
            rec.variance_qty = rec.actual_qty - rec.expected_qty if rec.state == 'done' else 0
            rec.variance_value = rec.variance_qty * rec.unit_cost

    @api.constrains('actual_qty')
    def _check_actual(self):
        if any(rec.actual_qty < 0 for rec in self):
            raise ValidationError(_('Counted quantity cannot be negative.'))

    @api.model_create_multi
    def create(self, vals_list):
        clean = []
        for vals in vals_list:
            vals = dict(vals)
            if set(vals) & {'state', 'count_date', 'expected_qty', 'unit_cost'}:
                raise UserError(_('Snapshot fields are generated only when recording a count.'))
            clean.append(vals)
        return super().create(clean)

    def write(self, vals):
        if set(vals) & {'state', 'count_date', 'expected_qty', 'unit_cost'}:
            raise UserError(_('Snapshot fields cannot be changed directly.'))
        if any(rec.state == 'done' for rec in self):
            raise UserError(_('Recorded counts are immutable. Create a new count instead.'))
        return super().write(vals)

    @api.ondelete(at_uninstall=False)
    def _prevent_recorded_delete(self):
        if any(rec.state == 'done' for rec in self):
            raise UserError(_('Recorded counts cannot be deleted.'))

    def action_record(self):
        for rec in self:
            if rec.state != 'draft':
                raise UserError(_('This count has already been recorded.'))
            if rec.location_id.usage != 'internal' or not rec.product_id.is_storable:
                raise ValidationError(_('Select an internal location and an inventory-tracked product.'))
            product = rec.product_id.with_company(rec.company_id)
            quants = self.env['stock.quant'].search([
                ('company_id', '=', rec.company_id.id),
                ('product_id', '=', product.id),
                ('location_id', '=', rec.location_id.id),
            ])
            super(RestaurantCount, rec).write({
                'expected_qty': sum(quants.mapped('quantity')),
                'unit_cost': product.standard_price,
                'count_date': fields.Datetime.now(),
                'state': 'done',
            })
        return True
