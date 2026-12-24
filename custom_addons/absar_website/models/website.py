from odoo import fields, models

HOME = "/home"
PAGES = ("home", "projects", "services", "company", "contact")


class Website(models.Model):
    _inherit = "website"

    absar_design = fields.Boolean(
        string="ABSAR design",
        help="Shows the ABSAR header, footer, styles and homepage on this website. "
             "Switch it off to go back to the previous homepage and header.",
    )
    absar_previous_homepage = fields.Char(string="Homepage before the ABSAR design")

    def write(self, vals):
        if "absar_design" not in vals:
            return super().write(vals)
        on = bool(vals["absar_design"])
        changing = self.filtered(lambda site: site.absar_design != on)
        res = super().write(vals)
        for site in changing:
            if on:
                super(Website, site).write({
                    "absar_previous_homepage": site.homepage_url,
                    "homepage_url": HOME,
                })
            else:
                values = {"absar_previous_homepage": False}
                if site.homepage_url == HOME:  # leave it alone if someone chose another one since
                    values["homepage_url"] = site.absar_previous_homepage
                super(Website, site).write(values)
        if changing:
            # the pages go offline with the design, and come back with it
            live = bool(self.env["website"].search_count([("absar_design", "=", True)]))
            keys = [f"absar_website.{name}" for name in PAGES]
            self.env["website.page"].search([("key", "in", keys)]).is_published = live
        return res
