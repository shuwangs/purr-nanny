"""Deliver veterinary reports through a configured SMTP server over TLS."""

import os
import smtplib
import ssl
from email.errors import HeaderParseError
from email.headerregistry import Address
from email.message import EmailMessage


def mailbox(value):
    if "\n" in value or "\r" in value:
        raise ValueError("Enter one valid email address.")
    try:
        address = Address(addr_spec=value)
    except HeaderParseError as exc:
        raise ValueError("Enter one valid email address.") from exc
    if not address.username or "." not in address.domain or not value.isascii():
        raise ValueError("Enter one valid email address.")
    return address


class ReportEmail:
    def __init__(self, host, port, sender, username, password):
        self.host = host
        self.port = port
        self.sender = mailbox(sender)
        self.username = username
        self.password = password

    @classmethod
    def from_environment(cls):
        host = os.getenv("CAT_NANNY_SMTP_HOST")
        if not host:
            return None
        return cls(
            host, int(os.getenv("CAT_NANNY_SMTP_PORT", "465")), os.environ["CAT_NANNY_SMTP_FROM"],
            os.getenv("CAT_NANNY_SMTP_USER"), os.getenv("CAT_NANNY_SMTP_PASSWORD"),
        )

    def send(self, recipient, report):
        message = EmailMessage()
        message["From"] = self.sender
        message["To"] = recipient
        message["Subject"] = "Purr Nanny veterinary report"
        message.set_content("Your requested Purr Nanny veterinary report is attached.")
        message.add_attachment(report, maintype="text", subtype="html", filename="vet-report.html")
        with smtplib.SMTP_SSL(self.host, self.port, timeout=15, context=ssl.create_default_context()) as smtp:
            if self.username:
                smtp.login(self.username, self.password or "")
            smtp.send_message(message)
