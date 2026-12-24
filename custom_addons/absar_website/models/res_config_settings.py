from odoo import fields, models


class ResConfigSettings(models.TransientModel):
    _inherit = "res.config.settings"

    absar_design = fields.Boolean(related="website_id.absar_design", readonly=False)
