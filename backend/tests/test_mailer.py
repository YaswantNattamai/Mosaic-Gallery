import smtplib

from app.mailer import SmtpMailer


class FakeSMTP:
    sent = []

    def __init__(self, host, port, timeout=None, context=None):
        self.host, self.port, self.calls = host, port, []

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def starttls(self, context=None):
        self.calls.append("starttls")

    def login(self, user, password):
        self.calls.append(("login", user))

    def send_message(self, msg):
        FakeSMTP.sent.append((self, msg))


async def test_smtp_starttls(monkeypatch):
    FakeSMTP.sent.clear()
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    m = SmtpMailer("smtp.example.com", 587, "user", "pw", "Mosaic <no-reply@example.com>")
    await m.send("a@example.com", "Your code", "Your code is 123456")
    conn, msg = FakeSMTP.sent[0]
    assert conn.calls == ["starttls", ("login", "user")]
    assert msg["To"] == "a@example.com" and msg["From"] == "Mosaic <no-reply@example.com>"
    assert "123456" in msg.get_content()


async def test_smtp_implicit_tls(monkeypatch):
    FakeSMTP.sent.clear()
    monkeypatch.setattr(smtplib, "SMTP_SSL", FakeSMTP)
    await SmtpMailer("smtp.example.com", 465, "u", "p", "x@example.com").send("a@example.com", "s", "b")
    assert FakeSMTP.sent[0][0].calls == [("login", "u")]
