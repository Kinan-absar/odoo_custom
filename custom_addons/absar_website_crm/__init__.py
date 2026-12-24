from . import models


def uninstall_hook(env):
    env["website"]._absar_contact_form("mail.mail")
