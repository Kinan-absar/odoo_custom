from odoo import api, fields, models


class StockMove(models.Model):
    _inherit = 'stock.move'

    restaurant_net_qty = fields.Float(
        string='Net consumption', compute='_compute_restaurant_net_qty',
        store=True, digits='Product Unit of Measure', aggregator='sum')
    restaurant_stock_uom_id = fields.Many2one(
        related='product_id.uom_id', string='Inventory UoM')
    restaurant_direction = fields.Selection(
        [('sale', 'Consumption'), ('return', 'Restock')],
        compute='_compute_restaurant_direction', string='Direction')

    @api.depends('quantity', 'product_uom', 'product_id.uom_id',
                 'location_id.usage', 'location_dest_id.usage')
    def _compute_restaurant_net_qty(self):
        for move in self:
            qty = 0.0
            if move.product_uom and move.product_id.uom_id:
                qty = move.product_uom._compute_quantity(
                    move.quantity, move.product_id.uom_id, round=False)
            move.restaurant_net_qty = (
                -qty if move.location_id.usage == 'customer' else
                qty if move.location_dest_id.usage == 'customer' else 0.0)

    @api.depends('location_id.usage', 'location_dest_id.usage')
    def _compute_restaurant_direction(self):
        for move in self:
            move.restaurant_direction = (
                'return' if move.location_id.usage == 'customer' else
                'sale' if move.location_dest_id.usage == 'customer' else False)
