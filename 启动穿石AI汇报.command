#!/bin/zsh
set -eu
cd "${0:A:h}"
exec /usr/bin/python3 -I -B -c 'import sys,os; sys.path.insert(0,os.getcwd()); from review_presenter import main; sys.exit(main())' "$@"
