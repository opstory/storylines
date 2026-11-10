#!/usr/bin/env python

# Kept for backward compatibility: `python app.py server ...` == `python -m storylines server ...`
from storylines.cli import main

if __name__ == "__main__":
    main()
