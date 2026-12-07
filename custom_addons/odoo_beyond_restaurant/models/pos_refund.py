from odoo import api, fields, models, _
from odoo.exceptions import AccessError, UserError


class PosOrderLine(models.Model):
    _inherit = 'pos.order.line'

    restaurant_restock_refund = fields.Boolean(
        string='Restock unused ingredients', default=False, copy=False,
        help='Only enable before payment when ingredients were never prepared and can actually return to stock.')

    @api.model_create_multi
    def create(self, vals_list):
        if any(v.get('restaurant_restock_refund') for v in vals_list):
            if not self.env.user.has_group('point_of_sale.group_pos_manager'):
                raise AccessError(_('Only a POS manager can authorize restaurant restocking.'))
        return super().create(vals_list)

    def write(self, vals):
        if 'restaurant_restock_refund' in vals:
            if not self.env.user.has_group('point_of_sale.group_pos_manager'):
                raise AccessError(_('Only a POS manager can authorize restaurant restocking.'))
            if any(line.order_id.state != 'draft' or line.qty >= 0 for line in self):
                raise UserError(_('Restocking must be authorized on a negative draft line before payment.'))
        return super().write(vals)

    def _restaurant_stock_lines(self):
        """Keep native handling for sales and ordinary merchandise."""
        keep = self
        for line in self.filtered(lambda l: l.qty < 0 and not l.restaurant_restock_refund):
            company = line.order_id.company_id
            product = line.product_id
            # The cashier need not have Manufacturing permissions. Only read the
            # applicable BoM, never elevate stock movements or financial records.
            bom = self.env['mrp.bom'].sudo().with_company(company)._bom_find(
                product, company_id=company.id, bom_type='phantom').get(product)
            if bom and bom.restaurant_recipe and bom.company_id == company:
                keep -= line
        return keep

    def _launch_stock_rule_from_pos_order_lines(self):
        lines = self._restaurant_stock_lines()
        if lines:
            return super(PosOrderLine, lines)._launch_stock_rule_from_pos_order_lines()


class StockPicking(models.Model):
    _inherit = 'stock.picking'

    def _create_picking_from_pos_order_lines(self, location_dest_id, lines, picking_type, partner=False):
        lines = lines._restaurant_stock_lines()
        if not lines:
            return self.env['stock.picking']
        return super()._create_picking_from_pos_order_lines(
            location_dest_id, lines, picking_type, partner=partner)
