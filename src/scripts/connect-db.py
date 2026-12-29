"""Saves the Supabase address as DATABASE_URL in .env. Asks for the password only if the address lacks it."""
import getpass
import os
import re
import sys
from urllib.parse import quote, unquote

address = input("Paste the Transaction pooler address: ").strip().strip("\"'")
match = re.fullmatch(r"(postgres(?:ql)?://[^:/@\s]+):(.*)@([^@/\s]+:6543/\S+)", address)
if not match:
    sys.exit("Not saved. That isn't the Transaction pooler address: it starts with postgresql:// and contains :6543.")
password = unquote(match[2])
if not password or "YOUR-PASSWORD" in password.upper():
    password = getpass.getpass("Database password (hidden as you type): ")
if not password:
    sys.exit("Not saved. The password was empty.")

lines = []
if os.path.exists(".env"):
    with open(".env") as f:
        lines = [line for line in f.read().splitlines() if not line.startswith("DATABASE_URL=")]
lines.append(f'DATABASE_URL="{match[1]}:{quote(password, safe="")}@{match[3]}"')
with open(os.open(".env", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
    f.write("\n".join(lines) + "\n")
os.chmod(".env", 0o600)
print("Saved .env. Testing the connection...", flush=True)
