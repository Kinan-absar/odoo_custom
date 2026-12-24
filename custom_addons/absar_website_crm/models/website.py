from lxml import etree

from odoo import api, models

# input name on the page: (as an email, as a CRM lead)
FIELDS = [("name", "contact_name"), ("company", "partner_name"), ("subject", "name")]


class Website(models.Model):
    _inherit = "website"

    @api.model
    def _absar_contact_form(self, target):
        """Point the ABSAR contact form at `target`: "crm.lead" or "mail.mail".

        The page itself is changed rather than an inherited view, because the website
        editor saves what is on screen and an inherited view would then no longer apply.
        """
        to_crm = target == "crm.lead"
        views = self.env["ir.ui.view"].with_context(active_test=False, lang="en_US").sudo()
        for view in views.search([("key", "=", "absar_website.contact")]):
            tree = etree.fromstring(view.arch_db)
            for form in tree.xpath("//form[@id='contactus_form']"):
                if form.get("data-model_name") == target:
                    continue
                form.set("data-model_name", target)
                inputs = {node.get("name"): node for node in form.iter("input")}
                for mail_name, lead_name in FIELDS:
                    node = inputs.get(mail_name if to_crm else lead_name)
                    if node is not None:
                        node.set("name", lead_name if to_crm else mail_name)
                recipient = inputs.get("email_to")
                if to_crm and recipient is not None:
                    recipient.getparent().getparent().remove(recipient.getparent())
                elif not to_crm and recipient is None:
                    form.append(etree.fromstring(
                        '<div class="s_website_form_field s_website_form_custom s_website_form_dnone"'
                        ' data-type="char" data-name="Field">'
                        '<input type="hidden" class="s_website_form_input" name="email_to"/></div>'
                    ))
                view.arch_db = etree.tostring(tree, encoding="unicode")
