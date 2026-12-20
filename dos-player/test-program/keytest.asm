; KEYTEST.COM - test program for the DOS player (written for this project).
; Every BIOS key event prints "K" + scan code + ascii, then the shift flags.
; Pressing G writes TESTSAVE.TXT (to test that file changes are kept).
; Esc quits.
org 100h
start:
    mov dx, hello
    mov ah, 9
    int 21h
loop:
    mov ah, 1          ; key waiting?
    int 16h
    jz flags
    mov ah, 0
    int 16h
    mov [key], ax
    mov dl, 'K'
    call putc
    mov al, [key+1]
    call hex
    mov al, [key]
    call hex
    mov dl, ' '
    call putc
    mov ax, [key]
    cmp ah, 01h        ; Esc
    je quit
    cmp ah, 22h        ; G
    jne loop
    call save
    jmp loop
flags:
    mov ah, 2          ; shift flags
    int 16h
    cmp al, [last]
    je loop
    mov [last], al
    mov dl, 'F'
    call putc
    mov al, [last]
    call hex
    mov dl, ' '
    call putc
    jmp loop
save:
    mov ah, 3Ch
    xor cx, cx
    mov dx, fname
    int 21h
    jc .done
    mov bx, ax
    mov ah, 40h
    mov cx, 5
    mov dx, content
    int 21h
    mov ah, 3Eh
    int 21h
    mov dx, saved
    mov ah, 9
    int 21h
.done:
    ret
quit:
    mov ax, 4C00h
    int 21h
hex:                    ; print AL as two hex digits
    push ax
    shr al, 4
    call nib
    pop ax
    and al, 0Fh
nib:
    add al, '0'
    cmp al, '9'
    jbe .ok
    add al, 7
.ok:
    mov dl, al
putc:
    mov ah, 2
    int 21h
    ret
last db 0FFh
key dw 0
hello db 'KEYTEST READY', 13, 10, '$'
saved db 'SAVED ', '$'
fname db 'TESTSAVE.TXT', 0
content db 'saved'
