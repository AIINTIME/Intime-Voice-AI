"""Spike step 2: REGISTER to the Vobiz outbound trunk using pyVoIP.

This authenticates and registers only — it does NOT place a call, so it's safe and free to run.
Confirms the credentials in .env are valid and the trunk accepts registration from this network.
"""

import os
import time

from dotenv import load_dotenv

load_dotenv()

from pyVoIP.VoIP.VoIP import InvalidStateError, VoIPPhone

HOST = os.environ["VOBIZ_OUTBOUND_SIP_HOST"]
USERNAME = os.environ["VOBIZ_OUTBOUND_SIP_USERNAME"]
PASSWORD = os.environ["VOBIZ_OUTBOUND_SIP_PASSWORD"]


def main():
    print(f"Registering to {HOST} as {USERNAME}...")
    phone = VoIPPhone(HOST, 5060, USERNAME, PASSWORD, myIP="0.0.0.0", sipPort=5070)
    try:
        phone.start()
        time.sleep(2)
        status = phone.get_status()
        print(f"Phone status: {status}")
    except InvalidStateError as e:
        print(f"REGISTER failed (invalid state): {e}")
    except Exception as e:
        print(f"REGISTER failed: {type(e).__name__}: {e}")
    finally:
        time.sleep(1)
        phone.stop()
        print("Stopped.")


if __name__ == "__main__":
    main()
