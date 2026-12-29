# Test-only independent 2x2 exact equal RGBA samples encoded differently.
proc ::fixtureV2Chunk {kind bytes} {
    set body "$kind$bytes"
    return "[binary format I [string length $bytes]]$body[binary format I [zlib crc32 $body]]"
}
proc ::fixtureV2Png {hex color} {
    set ihdr [binary format IIccccc 2 2 8 $color 0 0 0]
    return "[binary decode hex 89504e470d0a1a0a][::fixtureV2Chunk IHDR $ihdr][::fixtureV2Chunk IDAT [zlib compress [binary decode hex $hex]]][::fixtureV2Chunk IEND {}]"
}
proc ::fixtureV2Variants {} {
    list [::fixtureV2Png 00112233ff445566ff00778899ffaabbccff 6] \
         [::fixtureV2Png 01112233ff3333330001778899ff33333300 6] \
         [::fixtureV2Png 00112233ff445566ff00778899ffaabbcdff 6]
}
