# Deep recursion
# Runs main with a large stack, so a recursive search through 10^5 nodes doesn't crash.
import sys, threading

def main():
    pass

sys.setrecursionlimit(1 << 25)
threading.stack_size(1 << 27)
thread = threading.Thread(target=main)
thread.start()
thread.join()
