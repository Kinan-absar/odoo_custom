from datetime import datetime, time, timedelta

import pytz

from odoo import api, fields, models, _
from odoo.exceptions import ValidationError


class RestaurantDashboard(models.TransientModel):
    _name = 'obr.restaurant.dashboard'
    _description = 'Restaurant Operations Overview'

    date_from = fields.Date(required=True, default=fields.Date.context_today)
    date_to = fields.Date(required=True, default=fields.Date.context_today)
    company_id = fields.Many2one('res.company', default=lambda self: self.env.company, required=True, readonly=True)
    currency_id = fields.Many2one(related='company_id.currency_id')
    pos_access = fields.Boolean(compute='_compute_metrics')
    stock_access = fields.Boolean(compute='_compute_metrics')
    purchase_access = fields.Boolean(compute='_compute_metrics')
    pos_orders = fields.Integer(compute='_compute_metrics')
    net_sales = fields.Monetary(compute='_compute_metrics', currency_field='currency_id')
    other_currency_orders = fields.Integer(compute='_compute_metrics')
    recipe_count = fields.Integer(compute='_compute_metrics')
    posted_moves = fields.Integer(compute='_compute_metrics')
    scrap_count = fields.Integer(compute='_compute_metrics')
    reorder_count = fields.Integer(compute='_compute_metrics')
    rfq_count = fields.Integer(compute='_compute_metrics')

    @api.constrains('date_from', 'date_to', 'company_id')
    def _check_period(self):
        for rec in self:
            if rec.company_id not in self.env.companies:
                raise ValidationError(_('Select an allowed company.'))
            if rec.date_from > rec.date_to:
                raise ValidationError(_('Start date must not follow end date.'))

    @api.depends('date_from', 'date_to', 'company_id')
    def _compute_metrics(self):
        for rec in self:
            company = rec.company_id or self.env.company
            rec.pos_access = self.env.user.has_group('point_of_sale.group_pos_user')
            rec.stock_access = self.env.user.has_group('stock.group_stock_user')
            rec.purchase_access = self.env.user.has_group('purchase.group_purchase_user')
            rec.pos_orders = rec.net_sales = rec.other_currency_orders = 0
            rec.recipe_count = rec.posted_moves = rec.scrap_count = rec.reorder_count = rec.rfq_count = 0
            if not rec.date_from or not rec.date_to or rec.date_from > rec.date_to:
                continue
            tz = pytz.timezone(self.env.user.tz or 'UTC')
            start = tz.localize(datetime.combine(rec.date_from, time.min)).astimezone(pytz.UTC).replace(tzinfo=None)
            end = tz.localize(datetime.combine(rec.date_to + timedelta(days=1), time.min)).astimezone(pytz.UTC).replace(tzinfo=None)
            domain = [('company_id','=',company.id)]
            rec.recipe_count = self.env['mrp.bom'].search_count(domain + [('restaurant_recipe','=',True)])
            if rec.pos_access:
                orders = self.env['pos.order'].search(domain + [
                    ('state','in',['paid','done','invoiced']),
                    ('date_order','>=',start), ('date_order','<',end)])
                rec.pos_orders = len(orders)
                same = orders.filtered(lambda order: order.currency_id == company.currency_id)
                rec.net_sales = sum(order.amount_total - order.amount_tax for order in same)
                rec.other_currency_orders = len(orders - same)
            if rec.stock_access:
                rec.posted_moves = self.env['stock.move'].search_count(domain + [
                    ('state','=','done'), ('date','>=',start), ('date','<',end),
                    ('bom_line_id.bom_id.restaurant_recipe','=',True),
                    ('bom_line_id.bom_id.type','=','phantom'),
                    '|', ('location_id.usage','=','customer'), ('location_dest_id.usage','=','customer')])
                rec.scrap_count = self.env['stock.scrap'].search_count(domain + [
                    ('state','=','done'), ('date_done','>=',start), ('date_done','<',end)])
                if self.env.user.has_group('stock.group_stock_manager'):
                    rules = self.env['stock.warehouse.orderpoint'].search(domain)
                    rec.reorder_count = len(rules.filtered(lambda rule: rule.qty_to_order > 0))
            if rec.purchase_access:
                rec.rfq_count = self.env['purchase.order'].search_count(domain + [('state','in',['draft','sent'])])
