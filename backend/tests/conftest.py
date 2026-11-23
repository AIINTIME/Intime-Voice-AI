import os
import sys

# Make `app` importable regardless of the cwd pytest was invoked from.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
