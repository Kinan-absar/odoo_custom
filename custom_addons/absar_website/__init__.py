from . import models


def post_init_hook(env):
    """Switch the design on for the main website. Nothing of the old site is deleted."""
    website = env["website"].search([], order="sequence, id", limit=1)
    website.absar_design = True


def uninstall_hook(env):
    """Give every website its previous homepage back."""
    env["website"].search([("absar_design", "=", True)]).write({"absar_design": False})
